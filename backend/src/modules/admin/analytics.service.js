'use strict';

const {
  ACCOUNT_STATUS,
  PAYMENT_STATUS,
  TRANSACTION_TYPE,
  CURRENCY_TYPE,
  MATCH_STATUS,
  SUBSCRIPTION_STATUS,
  RANDOM_CHAT_STATUS,
} = require('../../config/constants');
const { User } = require('../users');
const { Match } = require('../matching');
const { Conversation } = require('../messaging');
const { Payment } = require('../payments');
const { Transaction } = require('../transactions');
const { Subscription } = require('../subscriptions');
const { RandomChatSession } = require('../random-chat');

async function getOverviewMetrics() {
  const now = new Date();
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const activeWindow = new Date(now.getTime() - 24 * 3600000);

  const [
    totalUsers,
    activeUsers,
    newRegistrationsToday,
    onlineUsers,
    totalMatches,
    activeConversations,
    pendingPaymentsCount,
    activeVipSubscriptions,
    revenueAgg,
    coinSalesAgg,
  ] = await Promise.all([
    User.countDocuments({ accountStatus: { $ne: ACCOUNT_STATUS.DELETED } }),
    User.countDocuments({ lastActiveAt: { $gte: activeWindow }, accountStatus: ACCOUNT_STATUS.ACTIVE }),
    User.countDocuments({ createdAt: { $gte: dayStart } }),
    User.countDocuments({ isOnline: true, accountStatus: ACCOUNT_STATUS.ACTIVE }),
    Match.countDocuments({ status: MATCH_STATUS.MATCHED }),
    Conversation.countDocuments({ lastMessageAt: { $ne: null } }),
    Payment.countDocuments({ status: PAYMENT_STATUS.PENDING }),
    Subscription.countDocuments({ status: SUBSCRIPTION_STATUS.ACTIVE, expiresAt: { $gt: now } }),
    Payment.aggregate([
      { $match: { status: PAYMENT_STATUS.APPROVED } },
      { $group: { _id: null, totalRevenue: { $sum: '$amountFiat' } } },
    ]),
    Transaction.aggregate([
      {
        $match: {
          type: TRANSACTION_TYPE.PURCHASE,
          currencyType: CURRENCY_TYPE.COIN,
        },
      },
      { $group: { _id: null, totalCoinsSold: { $sum: '$amount' } } },
    ]),
  ]);

  return {
    totalUsers,
    activeUsers,
    newRegistrationsToday,
    onlineUsers,
    totalMatches,
    activeConversations,
    pendingPaymentsCount,
    activeVipSubscriptions,
    totalRevenue: revenueAgg[0]?.totalRevenue || 0,
    coinSales: coinSalesAgg[0]?.totalCoinsSold || 0,
  };
}

async function getAnalyticsReport({ days = 30 } = {}) {
  const windowDays = Math.min(365, Math.max(1, Number(days)));
  const now = new Date();
  const since = new Date(now.getTime() - windowDays * 86400000);
  const dauSince = new Date(now.getTime() - 24 * 3600000);
  const mauSince = new Date(now.getTime() - 30 * 86400000);

  const [
    revenueByDay,
    registrationsByDay,
    dau,
    mau,
    coinConsumptionByType,
    paymentStatusCounts,
    subscriptionCounts,
    matchCount,
    randomChatStats,
  ] = await Promise.all([
    Payment.aggregate([
      { $match: { status: PAYMENT_STATUS.APPROVED, reviewedAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$reviewedAt' } },
          revenue: { $sum: '$amountFiat' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    User.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    User.countDocuments({ lastActiveAt: { $gte: dauSince } }),
    User.countDocuments({ lastActiveAt: { $gte: mauSince } }),
    Transaction.aggregate([
      {
        $match: {
          currencyType: CURRENCY_TYPE.COIN,
          type: {
            $in: [
              TRANSACTION_TYPE.DEBIT,
              TRANSACTION_TYPE.GIFT_PURCHASE,
              TRANSACTION_TYPE.SUBSCRIPTION_PAYMENT,
            ],
          },
          createdAt: { $gte: since },
        },
      },
      {
        $group: {
          _id: '$referenceType',
          coinsSpent: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
    ]),
    Payment.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Subscription.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Match.countDocuments({ status: MATCH_STATUS.MATCHED, matchedAt: { $gte: since } }),
    RandomChatSession.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$status', count: { $sum: 1 }, coinsCharged: { $sum: '$coinsCharged' } } },
    ]),
  ]);

  const paymentSummary = paymentStatusCounts.reduce((acc, row) => {
    acc[row._id] = row.count;
    return acc;
  }, {});
  const totalPaymentRequests = Object.values(paymentSummary).reduce((a, b) => a + b, 0);
  const approvedPayments = paymentSummary[PAYMENT_STATUS.APPROVED] || 0;
  const paymentConversionRate =
    totalPaymentRequests > 0 ? Math.round((approvedPayments / totalPaymentRequests) * 10000) / 100 : 0;

  const subSummary = subscriptionCounts.reduce((acc, row) => {
    acc[row._id] = row.count;
    return acc;
  }, {});

  const randomTotal = randomChatStats.reduce((sum, r) => sum + r.count, 0);
  const randomConverted =
    randomChatStats.find((r) => r._id === RANDOM_CHAT_STATUS.CONVERTED)?.count || 0;

  return {
    windowDays,
    activeUsers: { dau, mau },
    revenueByDay,
    registrationsByDay,
    coinConsumptionByType,
    payments: {
      breakdown: paymentSummary,
      total: totalPaymentRequests,
      conversionRatePercent: paymentConversionRate,
    },
    subscriptions: {
      active: subSummary[SUBSCRIPTION_STATUS.ACTIVE] || 0,
      expired: subSummary[SUBSCRIPTION_STATUS.EXPIRED] || 0,
      cancelled: subSummary[SUBSCRIPTION_STATUS.CANCELLED] || 0,
    },
    matchmaking: {
      totalMatched: matchCount,
      randomChatTotalSessions: randomTotal,
      randomChatConvertedToMatch: randomConverted,
    },
  };
}

module.exports = {
  getOverviewMetrics,
  getAnalyticsReport,
};
