'use strict';

const crypto = require('crypto');
const {
  ACCOUNT_STATUS,
  VERIFICATION_STATUS,
  MIN_ADULT_AGE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/AppError');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { User } = require('./index');
const { Profile } = require('../profiles');
const walletService = require('../wallet/wallet.service');
const moderationService = require('../moderation/moderation.service');
const { normalizeLanguage } = require('../../i18n/translations');

function generateReferralCodeString() {
  return `PM${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function registerOrFetchTelegramUser({
  telegramId,
  username = null,
  firstName = null,
  lastName = null,
  languageCode = 'en',
  referralCode = null,
}) {
  const cleanTelegramId = String(telegramId || '').trim();
  if (!cleanTelegramId) {
    throw new ValidationError('telegramId is required');
  }

  let user = await User.findOne({ telegramId: cleanTelegramId });
  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    const generatedCode = generateReferralCodeString();
    user = await User.create({
      telegramId: cleanTelegramId,
      username,
      firstName,
      lastName,
      languageCode: normalizeLanguage(languageCode),
      referralCode: generatedCode,
      accountStatus: ACCOUNT_STATUS.PENDING_VERIFICATION,
      verificationStatus: VERIFICATION_STATUS.UNVERIFIED,
      isOnline: true,
      lastActiveAt: new Date(),
    });

    await walletService.getOrCreateWallet(user._id);

    if (referralCode) {
      const referralsService = require('../referrals/referrals.service');
      await referralsService
        .applyReferralCode({
          referredUserId: user._id,
          referralCode,
        })
        .catch(() => null);
    }
  } else {
    if (user.accountStatus === ACCOUNT_STATUS.DELETED) {
      throw new AuthorizationError('This account has been deleted', 'ACCOUNT_DELETED');
    }
    user.username = username ?? user.username;
    user.firstName = firstName ?? user.firstName;
    user.lastName = lastName ?? user.lastName;
    user.isOnline = true;
    user.lastActiveAt = new Date();
    if (!user.referralCode) {
      user.referralCode = generateReferralCodeString();
    }
    await user.save();
  }

  return { user, isNewUser };
}

async function acceptTermsAndConfirmAdult({ userId, termsAccepted, isAdultConfirmed, age = null }) {
  if (!termsAccepted) {
    throw new ValidationError('You must accept the Terms of Service and Privacy Policy');
  }
  if (!isAdultConfirmed) {
    throw new ValidationError('You must confirm you are at least 18 years old');
  }
  if (age !== null && Number(age) < MIN_ADULT_AGE) {
    throw new ValidationError('Platform access is strictly limited to adults aged 18 or older');
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new NotFoundError('User not found');
  }

  const now = new Date();
  user.termsAccepted = true;
  user.termsAcceptedAt = now;
  user.isAdultConfirmed = true;
  if (user.verificationStatus === VERIFICATION_STATUS.UNVERIFIED) {
    user.verificationStatus = VERIFICATION_STATUS.PENDING;
  }
  user.registrationStep = 'verification';
  await user.save();

  return user;
}

async function completeAgeVerification({ userId, verified = true, adminId = null, reason = '' }) {
  const user = await User.findById(userId);
  if (!user) {
    throw new NotFoundError('User not found');
  }
  if (!user.termsAccepted || !user.isAdultConfirmed) {
    throw new ValidationError('User must accept Terms of Service and 18+ confirmation first');
  }

  if (verified) {
    user.verificationStatus = VERIFICATION_STATUS.VERIFIED;
    user.adultVerifiedAt = new Date();
    if (user.accountStatus === ACCOUNT_STATUS.PENDING_VERIFICATION) {
      user.accountStatus = ACCOUNT_STATUS.ACTIVE;
    }
    if (user.registrationStep === 'verification') {
      user.registrationStep = 'profile';
    }
  } else {
    user.verificationStatus = VERIFICATION_STATUS.REJECTED;
    user.accountStatus = ACCOUNT_STATUS.SUSPENDED;
    user.suspensionReason = reason || 'Adult age verification rejected';
  }

  await user.save();

  if (adminId) {
    await moderationService.logAudit({
      actorType: 'admin',
      actorId: adminId,
      action: verified ? 'user.verify_approve' : 'user.verify_reject',
      targetType: 'User',
      targetId: String(user._id),
      details: { reason },
    });
  }

  return user;
}

async function assertDatingEligible(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new NotFoundError('User not found');
  }

  if (user.accountStatus === ACCOUNT_STATUS.DELETED) {
    throw new AuthorizationError('Account has been deleted', 'ACCOUNT_DELETED');
  }
  if (user.accountStatus === ACCOUNT_STATUS.BANNED) {
    throw new AuthorizationError('Account has been banned', 'ACCOUNT_BANNED');
  }
  if (user.accountStatus === ACCOUNT_STATUS.SUSPENDED) {
    if (user.suspendedUntil && user.suspendedUntil <= new Date()) {
      user.accountStatus = ACCOUNT_STATUS.ACTIVE;
      user.suspensionReason = null;
      user.suspendedUntil = null;
      await user.save();
    } else {
      throw new AuthorizationError('Account is currently suspended', 'ACCOUNT_SUSPENDED');
    }
  }
  if (user.accountStatus === ACCOUNT_STATUS.PAUSED) {
    throw new AuthorizationError('Resume your profile visibility to use dating features', 'ACCOUNT_PAUSED');
  }
  if (!user.termsAccepted || !user.isAdultConfirmed) {
    throw new AuthorizationError('Terms acceptance and 18+ confirmation required', 'ADULT_CONSENT_REQUIRED');
  }
  if (user.verificationStatus !== VERIFICATION_STATUS.VERIFIED) {
    throw new AuthorizationError('Adult age verification is required before using dating features', 'ADULT_VERIFICATION_REQUIRED');
  }
  if (!user.profileCompleted) {
    throw new AuthorizationError('Please complete your profile first', 'PROFILE_INCOMPLETE');
  }

  return user;
}

async function updatePrivacySettings(userId, privacyUpdates) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  user.privacySettings = {
    ...user.privacySettings.toObject(),
    ...privacyUpdates,
  };
  await user.save();
  return user.privacySettings;
}

async function updateNotificationSettings(userId, notifUpdates) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  user.notificationSettings = {
    ...user.notificationSettings.toObject(),
    ...notifUpdates,
  };
  await user.save();
  return user.notificationSettings;
}

async function setProfilePaused(userId, paused) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  if (paused) {
    if (user.accountStatus === ACCOUNT_STATUS.ACTIVE) {
      user.accountStatus = ACCOUNT_STATUS.PAUSED;
    }
    await Profile.updateOne({ userId }, { $set: { isVisible: false } });
  } else {
    if (user.accountStatus === ACCOUNT_STATUS.PAUSED) {
      user.accountStatus = ACCOUNT_STATUS.ACTIVE;
    }
    await Profile.updateOne({ userId }, { $set: { isVisible: true } });
  }

  await user.save();
  return user;
}

async function deleteUserAccount(userId) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  user.accountStatus = ACCOUNT_STATUS.DELETED;
  user.deletedAt = new Date();
  user.isOnline = false;
  user.username = null;
  user.firstName = 'Deleted';
  user.lastName = 'User';
  await user.save();

  await Profile.updateOne(
    { userId },
    {
      $set: {
        isVisible: false,
        displayName: 'Deleted User',
        bio: '',
        photos: [],
        interests: [],
      },
    }
  );

  return { deleted: true, deletedAt: user.deletedAt };
}

async function updateRegistrationStep(userId, step) {
  return User.findByIdAndUpdate(
    userId,
    { $set: { registrationStep: step, lastActiveAt: new Date() } },
    { new: true }
  );
}

async function searchUsers(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.accountStatus) filter.accountStatus = query.accountStatus;
  if (query.verificationStatus) filter.verificationStatus = query.verificationStatus;
  if (query.isVip !== undefined) filter.isVip = query.isVip === true || query.isVip === 'true';
  if (query.search) {
    const regex = new RegExp(String(query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ telegramId: regex }, { username: regex }, { firstName: regex }, { referralCode: regex }];
  }

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    User.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function setLanguagePreference(userId, languageCode) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');
  user.languageCode = normalizeLanguage(languageCode);
  user.languageSelected = true;
  await user.save();
  return user;
}

module.exports = {
  registerOrFetchTelegramUser,
  acceptTermsAndConfirmAdult,
  completeAgeVerification,
  assertDatingEligible,
  updatePrivacySettings,
  updateNotificationSettings,
  setProfilePaused,
  deleteUserAccount,
  updateRegistrationStep,
  setLanguagePreference,
  searchUsers,
};
