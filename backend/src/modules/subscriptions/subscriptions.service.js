'use strict';

const {
  SUBSCRIPTION_STATUS,
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  NOTIFICATION_TYPE,
} = require('../../config/constants');
const { ValidationError, NotFoundError } = require('../../utils/AppError');
const { runInTransaction } = require('../../utils/transaction');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { SubscriptionPlan, Subscription } = require('./index');
const { User } = require('../users');
const walletService = require('../wallet/wallet.service');
const notificationsService = require('../notifications/notifications.service');

async function listPlans({ activeOnly = false } = {}) {
  const filter = activeOnly ? { isActive: true } : {};
  return SubscriptionPlan.find(filter).sort({ durationDays: 1, priceCoins: 1 }).lean();
}

async function createPlan(payload) {
  return SubscriptionPlan.create(payload);
}

async function updatePlan(planId, updates) {
  const plan = await SubscriptionPlan.findByIdAndUpdate(
    planId,
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!plan) throw new NotFoundError('Subscription plan not found');
  return plan;
}

async function subscribe({ userId, planId, paymentMethod = 'coins', idempotencyKey = null }) {
  if (!['coins', 'fiat'].includes(paymentMethod)) {
    throw new ValidationError('paymentMethod must be coins or fiat');
  }

  const plan = await SubscriptionPlan.findById(planId).lean();
  if (!plan || !plan.isActive) {
    throw new NotFoundError('Active subscription plan not found');
  }

  const currencyType = paymentMethod === 'coins' ? CURRENCY_TYPE.COIN : CURRENCY_TYPE.FIAT;
  const amount = paymentMethod === 'coins' ? plan.priceCoins : plan.priceFiat;
  if (!amount || amount <= 0) {
    throw new ValidationError(`Plan does not support ${paymentMethod} payment`);
  }

  const key = idempotencyKey || `sub:${userId}:${planId}:${Date.now()}`;

  const result = await runInTransaction(async (session) => {
    const debitResult = await walletService.debitWallet({
      userId,
      currencyType,
      amount,
      type: TRANSACTION_TYPE.SUBSCRIPTION_PAYMENT,
      idempotencyKey: key,
      referenceType: 'subscription',
      referenceId: String(plan._id),
      description: `VIP subscription: ${plan.name} (${plan.durationDays} days)`,
      metadata: { planId: String(plan._id), planSlug: plan.slug },
      session,
    });

    if (debitResult.idempotentReplay) {
      const existingSub = await Subscription.findOne({
        transactionId: debitResult.transaction._id,
      }).session(session || null);
      return { subscription: existingSub, wallet: debitResult.wallet, idempotentReplay: true };
    }

    const activeExisting = await Subscription.findOne({
      userId,
      status: SUBSCRIPTION_STATUS.ACTIVE,
      expiresAt: { $gt: new Date() },
    })
      .sort({ expiresAt: -1 })
      .session(session || null);

    const startsAt = activeExisting ? new Date(activeExisting.expiresAt) : new Date();
    const expiresAt = new Date(startsAt.getTime() + plan.durationDays * 86400000);

    const [subscription] = await Subscription.create(
      [
        {
          userId,
          planId: plan._id,
          status: SUBSCRIPTION_STATUS.ACTIVE,
          startsAt,
          expiresAt,
          transactionId: debitResult.transaction._id,
        },
      ],
      session ? { session } : undefined
    );

    await User.updateOne(
      { _id: userId },
      { $set: { isVip: true, vipExpiresAt: expiresAt } },
      session ? { session } : undefined
    );

    return { subscription, wallet: debitResult.wallet, idempotentReplay: false };
  });

  if (!result.idempotentReplay && result.subscription) {
    await notificationsService.notifyUser({
      userId,
      type: NOTIFICATION_TYPE.SUBSCRIPTION,
      title: 'VIP Membership Activated',
      body: `Your ${plan.name} membership is active until ${result.subscription.expiresAt.toISOString().slice(0, 10)}.`,
      data: { subscriptionId: String(result.subscription._id) },
    });
  }

  return result;
}

async function getUserSubscriptions(userId) {
  return Subscription.find({ userId })
    .populate('planId', 'name slug durationDays benefits')
    .sort({ createdAt: -1 })
    .lean();
}

async function listAllSubscriptions(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Subscription.find(filter)
      .populate('userId', 'telegramId username firstName isVip')
      .populate('planId', 'name durationDays priceCoins priceFiat')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Subscription.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function expireDueSubscriptions() {
  const now = new Date();
  const due = await Subscription.find({
    status: SUBSCRIPTION_STATUS.ACTIVE,
    expiresAt: { $lte: now },
  }).lean();

  let expiredCount = 0;
  for (const sub of due) {
    const res = await Subscription.updateOne(
      { _id: sub._id, status: SUBSCRIPTION_STATUS.ACTIVE },
      { $set: { status: SUBSCRIPTION_STATUS.EXPIRED } }
    );
    if (res.modifiedCount > 0) {
      expiredCount += 1;
      const anotherActive = await Subscription.findOne({
        userId: sub.userId,
        status: SUBSCRIPTION_STATUS.ACTIVE,
        expiresAt: { $gt: now },
      }).lean();

      if (!anotherActive) {
        await User.updateOne(
          { _id: sub.userId },
          { $set: { isVip: false, vipExpiresAt: null } }
        );
        await notificationsService.notifyUser({
          userId: sub.userId,
          type: NOTIFICATION_TYPE.SUBSCRIPTION,
          title: 'VIP Membership Expired',
          body: 'Your VIP subscription has expired. Renew anytime to keep your VIP perks.',
        });
      }
    }
  }

  return expiredCount;
}

async function sendRenewalReminders() {
  const now = new Date();
  const in48Hours = new Date(now.getTime() + 48 * 3600000);

  const candidates = await Subscription.find({
    status: SUBSCRIPTION_STATUS.ACTIVE,
    expiresAt: { $gt: now, $lte: in48Hours },
    renewalNotifiedAt: null,
  }).lean();

  let notified = 0;
  for (const sub of candidates) {
    await Subscription.updateOne({ _id: sub._id }, { $set: { renewalNotifiedAt: now } });
    await notificationsService.notifyUser({
      userId: sub.userId,
      type: NOTIFICATION_TYPE.SUBSCRIPTION,
      title: 'VIP Renewal Reminder',
      body: `Your VIP membership expires on ${sub.expiresAt.toISOString().slice(0, 10)}. Renew early to avoid interruption.`,
      data: { subscriptionId: String(sub._id) },
    });
    notified += 1;
  }
  return notified;
}

async function updateSubscriptionStatus({ subscriptionId, status, adminId = null }) {
  if (!Object.values(SUBSCRIPTION_STATUS).includes(status)) {
    throw new ValidationError('Invalid subscription status');
  }

  const sub = await Subscription.findById(subscriptionId);
  if (!sub) throw new NotFoundError('Subscription not found');

  sub.status = status;
  if (status === SUBSCRIPTION_STATUS.CANCELLED) {
    sub.cancelledAt = new Date();
  }
  await sub.save();

  const anotherActive = await Subscription.findOne({
    userId: sub.userId,
    status: SUBSCRIPTION_STATUS.ACTIVE,
    expiresAt: { $gt: new Date() },
  }).lean();

  await User.updateOne(
    { _id: sub.userId },
    {
      $set: {
        isVip: Boolean(anotherActive),
        vipExpiresAt: anotherActive ? anotherActive.expiresAt : null,
      },
    }
  );

  if (adminId) {
    const moderationService = require('../moderation/moderation.service');
    await moderationService.logAudit({
      actorType: 'admin',
      actorId: adminId,
      action: 'subscription.status_update',
      targetType: 'Subscription',
      targetId: String(sub._id),
      details: { status, userId: String(sub.userId) },
    });
  }

  return sub;
}

module.exports = {
  listPlans,
  createPlan,
  updatePlan,
  subscribe,
  getUserSubscriptions,
  listAllSubscriptions,
  expireDueSubscriptions,
  sendRenewalReminders,
  updateSubscriptionStatus,
};
