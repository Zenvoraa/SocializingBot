'use strict';

const {
  ACCOUNT_STATUS,
  VERIFICATION_STATUS,
  PREFERRED_GENDER,
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  MIN_ADULT_AGE,
  MAX_ALLOWED_AGE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/AppError');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const Profile = require('./profile.model');
const { User, PlatformSetting } = require('../users');
const { ProfileInteraction } = require('../matching');
const moderationService = require('../moderation/moderation.service');
const usersService = require('../users/users.service');
const walletService = require('../wallet/wallet.service');
const coinsService = require('../coins/coins.service');
const { getRedisClient } = require('../../config/redis');

function calculateCompletionPercentage(profile) {
  let score = 0;
  if (profile.displayName) score += 15;
  if (profile.gender) score += 15;
  if (profile.preferredGender) score += 10;
  if (profile.age >= MIN_ADULT_AGE) score += 15;
  if (profile.city) score += 15;
  if (profile.bio && profile.bio.trim().length >= 10) score += 10;
  if (Array.isArray(profile.interests) && profile.interests.length > 0) score += 10;
  // Profile photos are intentionally disabled.
  return Math.min(100, score);
}

function sanitizePublicProfile(profile, user) {
  if (!profile) return null;
  const hideOnline = user?.privacySettings?.hideOnlineStatus === true;
  const showCity = user?.privacySettings?.showCity !== false;

  return {
    userId: String(profile.userId),
    displayName: profile.displayName,
    gender: profile.gender,
    age: profile.age,
    city: showCity ? profile.city : null,
    country: showCity ? profile.country : null,
    bio: profile.bio,
    interests: profile.interests,
    photos: Array.isArray(profile.photos)
      ? profile.photos.slice(0, 1).filter((photo) => photo?.fileId).map((photo) => ({ fileId: photo.fileId }))
      : [],
    isVip: Boolean(user?.isVip),
    isOnline: hideOnline ? null : Boolean(user?.isOnline),
    lastActiveAt: hideOnline ? null : user?.lastActiveAt,
    completionPercentage: profile.completionPercentage,
    isBoosted: Boolean(profile.boostedUntil && profile.boostedUntil > new Date()),
  };
}

async function upsertProfile(userId, payload) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  if (payload.age !== undefined && Number(payload.age) < MIN_ADULT_AGE) {
    throw new ValidationError(`Age must be at least ${MIN_ADULT_AGE}`);
  }
  if (
    payload.preferredAgeMin !== undefined &&
    payload.preferredAgeMax !== undefined &&
    Number(payload.preferredAgeMin) > Number(payload.preferredAgeMax)
  ) {
    throw new ValidationError('preferredAgeMin cannot exceed preferredAgeMax');
  }

  const existing = await Profile.findOne({ userId });
  const merged = {
    ...(existing ? existing.toObject() : {}),
    ...payload,
    userId,
  };

  const requestedPhotos = Object.prototype.hasOwnProperty.call(payload, 'photos')
    ? payload.photos
    : existing?.photos;
  merged.photos = Array.isArray(requestedPhotos)
    ? requestedPhotos.slice(0, 1).filter((photo) => photo?.fileId).map((photo) => ({
        fileId: String(photo.fileId).trim(),
        isPrimary: true,
      }))
    : [];

  merged.completionPercentage = calculateCompletionPercentage(merged);

  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $set: merged },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );

  const isComplete =
    Boolean(profile.displayName) &&
    Boolean(profile.gender) &&
    Boolean(profile.age >= MIN_ADULT_AGE) &&
    Boolean(profile.city);

  const wasCompleted = user.profileCompleted;
  user.profileCompleted = isComplete;
  if (isComplete && user.registrationStep === 'profile') {
    user.registrationStep = 'completed';
  }
  if (
    isComplete &&
    user.verificationStatus === VERIFICATION_STATUS.VERIFIED &&
    user.accountStatus === ACCOUNT_STATUS.PENDING_VERIFICATION
  ) {
    user.accountStatus = ACCOUNT_STATUS.ACTIVE;
  }
  await user.save();

  if (isComplete && !wasCompleted && profile.completionPercentage >= 80) {
    const referralsService = require('../referrals/referrals.service');
    await referralsService.claimProfileCompletionReward(userId).catch(() => null);
    await referralsService.qualifyReferralIfEligible(userId).catch(() => null);
  }

  return profile;
}

async function getOwnProfile(userId) {
  const [user, profile] = await Promise.all([
    User.findById(userId).lean(),
    Profile.findOne({ userId }).lean(),
  ]);
  if (!user) throw new NotFoundError('User not found');
  return { user, profile };
}

async function getPublicProfile(viewerId, targetUserId) {
  await usersService.assertDatingEligible(viewerId);
  if (String(viewerId) !== String(targetUserId)) {
    const blocked = await moderationService.isBlockedBetween(viewerId, targetUserId);
    if (blocked) {
      throw new AuthorizationError('Profile is unavailable');
    }
  }

  const [targetUser, targetProfile] = await Promise.all([
    User.findById(targetUserId).lean(),
    Profile.findOne({ userId: targetUserId }).lean(),
  ]);

  if (
    !targetUser ||
    !targetProfile ||
    !targetProfile.isVisible ||
    targetUser.accountStatus !== ACCOUNT_STATUS.ACTIVE ||
    targetUser.verificationStatus !== VERIFICATION_STATUS.VERIFIED
  ) {
    throw new NotFoundError('Profile not found or unavailable');
  }

  return sanitizePublicProfile(targetProfile, targetUser);
}

async function boostProfile(userId, idempotencyKey = null) {
  await usersService.assertDatingEligible(userId);
  const pricing = await coinsService.getActionCost('profile_boost');

  const key = idempotencyKey || `boost:${userId}:${new Date().toISOString().slice(0, 13)}`;
  let debitResult = null;
  if (pricing.coinCost > 0) {
    debitResult = await walletService.debitWallet({
      userId,
      currencyType: CURRENCY_TYPE.COIN,
      amount: pricing.coinCost,
      type: TRANSACTION_TYPE.DEBIT,
      idempotencyKey: key,
      referenceType: 'boost',
      referenceId: String(userId),
      description: '24-hour profile visibility boost',
    });
  }

  const boostedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const profile = await Profile.findOneAndUpdate(
    { userId },
    { $set: { boostedUntil } },
    { new: true }
  );

  return { profile, transaction: debitResult?.transaction || null };
}

async function discoverProfiles(userId, query = {}) {
  const actor = await usersService.assertDatingEligible(userId);
  const ownProfile = await Profile.findOne({ userId }).lean();
  if (!ownProfile) {
    throw new NotFoundError('Own profile not found');
  }

  const { page, limit, skip } = parsePagination(query, { limit: 10, maxLimit: 30 });

  const configDoc = await PlatformSetting.findOne({ key: 'matching_config' }).lean();
  const matchingConfig = configDoc?.value || {};
  const dailyCap = actor.isVip
    ? matchingConfig.vipDailyDiscoveryLimit || 100
    : matchingConfig.freeDailyDiscoveryLimit || 20;

  // Enforce daily discovery cap via Redis counter if Redis is online
  try {
    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      const todayKey = `discovery:count:${userId}:${new Date().toISOString().slice(0, 10)}`;
      const current = Number((await redis.get(todayKey)) || 0);
      if (current >= dailyCap) {
        throw new AuthorizationError('Daily discovery limit reached; upgrade to VIP or unlock extra discovery', 'DISCOVERY_LIMIT_REACHED');
      }
      await redis.multi().incrby(todayKey, 1).expire(todayKey, 86400).exec();
    }
  } catch (err) {
    if (err instanceof AuthorizationError) throw err;
  }

  const [blockedIds, interactions] = await Promise.all([
    moderationService.getBlockedUserIds(userId),
    ProfileInteraction.find({ actorId: userId }).select('targetId').lean(),
  ]);

  const excludedIds = new Set([
    String(userId),
    ...blockedIds.map(String),
    ...interactions.map((i) => String(i.targetId)),
  ]);

  const eligibleUsers = await User.find({
    accountStatus: ACCOUNT_STATUS.ACTIVE,
    verificationStatus: VERIFICATION_STATUS.VERIFIED,
    profileCompleted: true,
    _id: { $nin: Array.from(excludedIds) },
  })
    .sort({ lastActiveAt: -1 })
    .limit(300)
    .select('_id isVip isOnline lastActiveAt privacySettings')
    .lean();

  const eligibleMap = new Map(eligibleUsers.map((u) => [String(u._id), u]));
  const candidateUserIds = eligibleUsers.map((u) => u._id);

  const profileFilter = {
    userId: { $in: candidateUserIds },
    isVisible: true,
    age: {
      $gte: Math.max(MIN_ADULT_AGE, ownProfile.preferredAgeMin || MIN_ADULT_AGE),
      $lte: Math.min(MAX_ALLOWED_AGE, ownProfile.preferredAgeMax || MAX_ALLOWED_AGE),
    },
  };

  if (ownProfile.preferredGender && ownProfile.preferredGender !== PREFERRED_GENDER.ALL) {
    profileFilter.gender = ownProfile.preferredGender;
  }

  // Advanced filters restricted to VIP
  if (query.city || query.interest) {
    if (!actor.isVip) {
      throw new AuthorizationError('Advanced discovery filters require VIP membership', 'VIP_REQUIRED');
    }
    if (query.city) {
      const escapedCity = String(query.city)
        .trim()
        .slice(0, 80)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      profileFilter.city = new RegExp(`^${escapedCity}$`, 'i');
    }
    if (query.interest) profileFilter.interests = String(query.interest).trim().slice(0, 40);
  }

  const [profiles, total] = await Promise.all([
    Profile.find(profileFilter)
      .sort({ boostedUntil: -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Profile.countDocuments(profileFilter),
  ]);

  const items = profiles.map((p) => sanitizePublicProfile(p, eligibleMap.get(String(p.userId))));

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

module.exports = {
  calculateCompletionPercentage,
  sanitizePublicProfile,
  upsertProfile,
  getOwnProfile,
  getPublicProfile,
  boostProfile,
  discoverProfiles,
};
