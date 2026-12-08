'use strict';

const {
  ACCOUNT_STATUS,
  VERIFICATION_STATUS,
  PREFERRED_GENDER,
  MATCH_STATUS,
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  NOTIFICATION_TYPE,
  MIN_ADULT_AGE,
  MAX_ALLOWED_AGE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/AppError');
const { buildPairKey } = require('../../utils/pairKey');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { Match, ProfileInteraction } = require('./index');
const { User, PlatformSetting } = require('../users');
const { Profile } = require('../profiles');
const { sanitizePublicProfile } = require('../profiles/profiles.service');
const usersService = require('../users/users.service');
const moderationService = require('../moderation/moderation.service');
const walletService = require('../wallet/wallet.service');
const coinsService = require('../coins/coins.service');
const messagingService = require('../messaging/messaging.service');
const notificationsService = require('../notifications/notifications.service');

function computeCompatibilityScore(actorProfile, candidateProfile, candidateUser, weights) {
  let score = 0;

  if (
    actorProfile.city &&
    candidateProfile.city &&
    actorProfile.city.toLowerCase() === candidateProfile.city.toLowerCase()
  ) {
    score += weights.weightSameCity ?? 20;
  }

  const actorInterests = new Set((actorProfile.interests || []).map((i) => i.toLowerCase()));
  let sharedCount = 0;
  for (const interest of candidateProfile.interests || []) {
    if (actorInterests.has(String(interest).toLowerCase())) {
      sharedCount += 1;
    }
  }
  score += sharedCount * (weights.weightSharedInterest ?? 15);

  const ageDiff = Math.abs((actorProfile.age || 25) - (candidateProfile.age || 25));
  score += Math.max(0, 15 - ageDiff);

  if (candidateUser.lastActiveAt) {
    const hoursAgo = (Date.now() - new Date(candidateUser.lastActiveAt).getTime()) / 3600000;
    if (hoursAgo <= 24) {
      score += weights.weightRecentActivity ?? 15;
    } else if (hoursAgo <= 72) {
      score += Math.floor((weights.weightRecentActivity ?? 15) / 2);
    }
  }

  if (candidateProfile.boostedUntil && new Date(candidateProfile.boostedUntil) > new Date()) {
    score += weights.weightBoosted ?? 25;
  }

  if (candidateUser.isVip) {
    score += 10;
  }

  return score;
}

async function getSmartMatches(userId, { limit = 10 } = {}) {
  await usersService.assertDatingEligible(userId);
  const ownProfile = await Profile.findOne({ userId }).lean();
  if (!ownProfile) throw new NotFoundError('Profile not found');

  const [configDoc, blockedIds, interactions, existingMatches] = await Promise.all([
    PlatformSetting.findOne({ key: 'matching_config' }).lean(),
    moderationService.getBlockedUserIds(userId),
    ProfileInteraction.find({ actorId: userId }).select('targetId').lean(),
    Match.find({ users: userId }).select('users').lean(),
  ]);

  const weights = configDoc?.value || {};
  const excludedIds = new Set([
    String(userId),
    ...blockedIds.map(String),
    ...interactions.map((i) => String(i.targetId)),
  ]);
  for (const m of existingMatches) {
    for (const u of m.users) {
      if (String(u) !== String(userId)) excludedIds.add(String(u));
    }
  }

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

  const userMap = new Map(eligibleUsers.map((u) => [String(u._id), u]));

  const filter = {
    userId: { $in: eligibleUsers.map((u) => u._id) },
    isVisible: true,
    age: {
      $gte: Math.max(MIN_ADULT_AGE, ownProfile.preferredAgeMin || MIN_ADULT_AGE),
      $lte: Math.min(MAX_ALLOWED_AGE, ownProfile.preferredAgeMax || MAX_ALLOWED_AGE),
    },
  };

  if (ownProfile.preferredGender && ownProfile.preferredGender !== PREFERRED_GENDER.ALL) {
    filter.gender = ownProfile.preferredGender;
  }

  const candidates = await Profile.find(filter).limit(100).lean();

  const ranked = candidates
    .filter((cand) => {
      // Mutual preferred gender check
      if (cand.preferredGender && cand.preferredGender !== PREFERRED_GENDER.ALL) {
        return cand.preferredGender === ownProfile.gender;
      }
      return true;
    })
    .map((cand) => {
      const candidateUser = userMap.get(String(cand.userId));
      const matchScore = computeCompatibilityScore(ownProfile, cand, candidateUser, weights);
      return {
        profile: sanitizePublicProfile(cand, candidateUser),
        matchScore,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, Math.min(30, Math.max(1, Number(limit))));

  return ranked;
}

async function interactWithProfile({ actorId, targetId, action, idempotencyKey = null }) {
  if (!['view', 'like', 'pass', 'special_request'].includes(action)) {
    throw new ValidationError('Invalid profile interaction action');
  }
  if (String(actorId) === String(targetId)) {
    throw new ValidationError('Cannot interact with your own profile');
  }

  await usersService.assertDatingEligible(actorId);
  await usersService.assertDatingEligible(targetId);

  const blocked = await moderationService.isBlockedBetween(actorId, targetId);
  if (blocked) {
    throw new AuthorizationError('Cannot interact with a blocked user');
  }

  if (action === 'special_request') {
    const pricing = await coinsService.getActionCost('special_intro_request');
    if (pricing.coinCost > 0) {
      await walletService.debitWallet({
        userId: actorId,
        currencyType: CURRENCY_TYPE.COIN,
        amount: pricing.coinCost,
        type: TRANSACTION_TYPE.DEBIT,
        idempotencyKey: idempotencyKey || `special_req:${actorId}:${targetId}`,
        referenceType: 'match_request',
        referenceId: String(targetId),
        description: 'Special introduction request',
      });
    }
  }

  await ProfileInteraction.findOneAndUpdate(
    { actorId, targetId },
    { $set: { action } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  if (action === 'view' || action === 'pass') {
    return { action, matched: false };
  }

  const pairKey = buildPairKey(actorId, targetId);
  const reciprocalLike = await ProfileInteraction.findOne({
    actorId: targetId,
    targetId: actorId,
    action: { $in: ['like', 'special_request'] },
  }).lean();

  if (reciprocalLike) {
    const match = await Match.findOneAndUpdate(
      { pairKey },
      {
        $set: {
          users: [actorId, targetId],
          pairKey,
          initiatedBy: actorId,
          status: MATCH_STATUS.MATCHED,
          isSpecialRequest: action === 'special_request',
          matchedAt: new Date(),
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const conversation = await messagingService.getOrCreateConversation(actorId, targetId, match._id);

    await Promise.all([
      notificationsService.notifyUser({
        userId: actorId,
        type: NOTIFICATION_TYPE.MATCH,
        title: "It's a Match!",
        body: 'You have a new mutual match. Start a conversation now!',
        data: { matchId: String(match._id), conversationId: String(conversation._id) },
      }),
      notificationsService.notifyUser({
        userId: targetId,
        type: NOTIFICATION_TYPE.MATCH,
        title: "It's a Match!",
        body: 'Someone liked you back! Start a conversation now.',
        data: { matchId: String(match._id), conversationId: String(conversation._id) },
      }),
    ]);

    return { action, matched: true, match, conversation };
  }

  if (action === 'special_request') {
    const match = await Match.findOneAndUpdate(
      { pairKey },
      {
        $setOnInsert: {
          users: [actorId, targetId],
          pairKey,
          initiatedBy: actorId,
          status: MATCH_STATUS.PENDING,
          isSpecialRequest: true,
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    await notificationsService.notifyUser({
      userId: targetId,
      type: NOTIFICATION_TYPE.MATCH,
      title: 'Special Connection Request',
      body: 'Someone sent you a special introduction request!',
      data: { matchId: String(match._id) },
    });

    return { action, matched: false, match };
  }

  return { action, matched: false };
}

async function respondToMatch({ matchId, userId, accept }) {
  const match = await Match.findById(matchId);
  if (!match) throw new NotFoundError('Match request not found');

  const isParticipant = match.users.some((id) => String(id) === String(userId));
  if (!isParticipant || String(match.initiatedBy) === String(userId)) {
    throw new AuthorizationError('You cannot respond to this match request');
  }

  if (match.status !== MATCH_STATUS.PENDING) {
    return { match, conversation: null };
  }

  if (!accept) {
    match.status = MATCH_STATUS.REJECTED;
    await match.save();
    return { match, conversation: null };
  }

  match.status = MATCH_STATUS.MATCHED;
  match.matchedAt = new Date();
  await match.save();

  const [userA, userB] = match.users;
  const conversation = await messagingService.getOrCreateConversation(userA, userB, match._id);

  await notificationsService.notifyUser({
    userId: match.initiatedBy,
    type: NOTIFICATION_TYPE.MATCH,
    title: 'Connection Request Accepted',
    body: 'Your special connection request was accepted!',
    data: { matchId: String(match._id), conversationId: String(conversation._id) },
  });

  return { match, conversation };
}

async function listUserMatches(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { users: userId };
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Match.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Match.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

module.exports = {
  getSmartMatches,
  interactWithProfile,
  respondToMatch,
  listUserMatches,
};
