'use strict';

const { ACCOUNT_STATUS, NOTIFICATION_TYPE } = require('../../config/constants');
const { NotFoundError, ValidationError } = require('../../utils/AppError');
const { User, PlatformSetting } = require('../users');
const { Profile } = require('../profiles');
const { Wallet } = require('../wallet');
const { Transaction } = require('../transactions');
const { Subscription } = require('../subscriptions');
const { Report } = require('../moderation');
const moderationService = require('../moderation/moderation.service');
const notificationsService = require('../notifications/notifications.service');

async function getUserDetail(userId) {
  const [user, profile, wallet, activeSubscription, reportsAgainst, transactions] = await Promise.all([
    User.findById(userId).lean(),
    Profile.findOne({ userId }).lean(),
    Wallet.findOne({ userId }).lean(),
    Subscription.findOne({ userId, status: 'active' }).populate('planId').lean(),
    Report.find({ reportedUserId: userId }).sort({ createdAt: -1 }).limit(10).lean(),
    Transaction.find({ userId }).sort({ createdAt: -1 }).limit(25).lean(),
  ]);

  if (!user) throw new NotFoundError('User not found');

  return {
    user,
    profile,
    wallet,
    activeSubscription,
    reportsAgainst,
    transactions,
  };
}

async function suspendUser({ userId, adminId, reason, days = 7 }) {
  if (!reason || String(reason).trim().length < 3) {
    throw new ValidationError('Suspension reason is required');
  }

  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  const until = days > 0 ? new Date(Date.now() + days * 86400000) : null;
  user.accountStatus = ACCOUNT_STATUS.SUSPENDED;
  user.suspensionReason = String(reason).trim();
  user.suspendedUntil = until;
  await user.save();

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'user.suspend',
    targetType: 'User',
    targetId: String(user._id),
    details: { reason: user.suspensionReason, suspendedUntil: until },
  });

  await notificationsService.notifyUser({
    userId: user._id,
    type: NOTIFICATION_TYPE.MODERATION,
    title: 'Account Suspended',
    body: `Your account has been suspended: ${user.suspensionReason}`,
  });

  return user;
}

async function restoreUser({ userId, adminId, reason = 'Restored by administrator' }) {
  const user = await User.findById(userId);
  if (!user) throw new NotFoundError('User not found');

  user.accountStatus = ACCOUNT_STATUS.ACTIVE;
  user.suspensionReason = null;
  user.suspendedUntil = null;
  await user.save();

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'user.restore',
    targetType: 'User',
    targetId: String(user._id),
    details: { reason },
  });

  await notificationsService.notifyUser({
    userId: user._id,
    type: NOTIFICATION_TYPE.SYSTEM,
    title: 'Account Restored',
    body: 'Your account access has been restored.',
  });

  return user;
}

async function listSettings(category = null) {
  const filter = category ? { category } : {};
  return PlatformSetting.find(filter).sort({ category: 1, key: 1 }).lean();
}

async function updateSetting({ key, value, category = 'platform', description = '', adminId }) {
  const setting = await PlatformSetting.findOneAndUpdate(
    { key },
    {
      $set: {
        key,
        value,
        category,
        ...(description ? { description } : {}),
        updatedBy: adminId,
      },
    },
    { new: true, upsert: true, runValidators: true }
  );

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'setting.update',
    targetType: 'PlatformSetting',
    targetId: key,
    details: { category },
  });

  return setting;
}

module.exports = {
  getUserDetail,
  suspendUser,
  restoreUser,
  listSettings,
  updateSetting,
};
