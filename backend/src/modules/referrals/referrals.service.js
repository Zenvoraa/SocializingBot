'use strict';

const {
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  VERIFICATION_STATUS,
  NOTIFICATION_TYPE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
} = require('../../utils/AppError');
const { runInTransaction } = require('../../utils/transaction');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { Referral, RewardClaim } = require('./index');
const { User, PlatformSetting } = require('../users');
const walletService = require('../wallet/wallet.service');
const notificationsService = require('../notifications/notifications.service');

async function getRewardConfig() {
  const setting = await PlatformSetting.findOne({ key: 'referral_rewards' }).lean();
  return (
    setting?.value || {
      referrerBonusCoins: 20,
      referredBonusCoins: 10,
      dailyCheckinCoins: 3,
      profileCompletionCoins: 15,
      maxReferralsPerDay: 10,
    }
  );
}

async function applyReferralCode({ referredUserId, referralCode }) {
  const cleanCode = String(referralCode || '').trim().toUpperCase();
  if (!cleanCode) {
    throw new ValidationError('Referral code is required');
  }

  const [referredUser, referrer, existingReferral] = await Promise.all([
    User.findById(referredUserId),
    User.findOne({ referralCode: cleanCode }),
    Referral.findOne({ referredUserId }).lean(),
  ]);

  if (!referredUser) throw new NotFoundError('User not found');
  if (!referrer) throw new NotFoundError('Referral code not found');
  if (String(referrer._id) === String(referredUser._id)) {
    throw new ValidationError('You cannot use your own referral code');
  }
  if (existingReferral || referredUser.referredBy) {
    throw new ConflictError('A referral has already been applied to this account');
  }

  const config = await getRewardConfig();
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const referrerTodayCount = await Referral.countDocuments({
    referrerId: referrer._id,
    createdAt: { $gte: dayStart },
  });

  if (referrerTodayCount >= (config.maxReferralsPerDay || 10)) {
    throw new RateLimitError('Referrer has reached the daily referral limit');
  }

  const referral = await Referral.create({
    referrerId: referrer._id,
    referredUserId: referredUser._id,
    referralCodeUsed: cleanCode,
    status: 'pending',
  });

  referredUser.referredBy = referrer._id;
  await referredUser.save();

  return referral;
}

async function qualifyReferralIfEligible(referredUserId) {
  const user = await User.findById(referredUserId).lean();
  if (
    !user ||
    !user.termsAccepted ||
    !user.isAdultConfirmed ||
    user.verificationStatus !== VERIFICATION_STATUS.VERIFIED ||
    !user.profileCompleted
  ) {
    return null;
  }

  const referral = await Referral.findOneAndUpdate(
    { referredUserId, status: 'pending' },
    { $set: { status: 'qualified', qualifiedAt: new Date() } },
    { new: true }
  );

  if (!referral) {
    return null;
  }

  const config = await getRewardConfig();
  const referrerBonus = config.referrerBonusCoins || 0;
  const referredBonus = config.referredBonusCoins || 0;

  let referrerTx = null;
  if (referrerBonus > 0) {
    const res = await walletService.creditWallet({
      userId: referral.referrerId,
      currencyType: CURRENCY_TYPE.COIN,
      amount: referrerBonus,
      type: TRANSACTION_TYPE.REWARD,
      idempotencyKey: `ref_referrer:${referral._id}`,
      referenceType: 'referral',
      referenceId: String(referral._id),
      description: 'Referral reward bonus for inviting a verified member',
    });
    referrerTx = res.transaction;
  }

  if (referredBonus > 0) {
    await walletService.creditWallet({
      userId: referral.referredUserId,
      currencyType: CURRENCY_TYPE.COIN,
      amount: referredBonus,
      type: TRANSACTION_TYPE.REWARD,
      idempotencyKey: `ref_referred:${referral._id}`,
      referenceType: 'referral',
      referenceId: String(referral._id),
      description: 'Welcome referral bonus',
    });
  }

  await Referral.updateOne(
    { _id: referral._id },
    {
      $set: {
        status: 'rewarded',
        rewardCoins: referrerBonus,
        rewardTransactionId: referrerTx ? referrerTx._id : null,
        rewardedAt: new Date(),
      },
    }
  );

  await notificationsService.notifyUser({
    userId: referral.referrerId,
    type: NOTIFICATION_TYPE.REWARD,
    title: 'Referral Reward Earned!',
    body: `Your invited friend completed registration and verification. You earned ${referrerBonus} coins!`,
    data: { referralId: String(referral._id) },
  });

  return referral;
}

async function claimIdempotentReward({ userId, rewardType, claimKey, coins, description }) {
  if (!coins || coins <= 0) {
    throw new ValidationError('Reward amount is not configured');
  }

  return runInTransaction(async (session) => {
    const existing = await RewardClaim.findOne({ claimKey }).session(session || null);
    if (existing) {
      throw new ConflictError('This reward has already been claimed', 'REWARD_ALREADY_CLAIMED');
    }

    const creditResult = await walletService.creditWallet({
      userId,
      currencyType: CURRENCY_TYPE.COIN,
      amount: coins,
      type: TRANSACTION_TYPE.REWARD,
      idempotencyKey: `reward_claim:${claimKey}`,
      referenceType: 'reward',
      referenceId: claimKey,
      description,
      session,
    });

    try {
      const [claim] = await RewardClaim.create(
        [
          {
            userId,
            rewardType,
            claimKey,
            coinsAwarded: coins,
            transactionId: creditResult.transaction._id,
          },
        ],
        session ? { session } : undefined
      );
      return { claim, wallet: creditResult.wallet };
    } catch (err) {
      if (err.code === 11000) {
        throw new ConflictError('This reward has already been claimed', 'REWARD_ALREADY_CLAIMED');
      }
      throw err;
    }
  });
}

async function claimDailyReward(userId) {
  const user = await User.findById(userId).lean();
  if (!user) throw new NotFoundError('User not found');

  const config = await getRewardConfig();
  const today = new Date().toISOString().slice(0, 10);
  const claimKey = `daily:${userId}:${today}`;

  return claimIdempotentReward({
    userId,
    rewardType: 'daily_checkin',
    claimKey,
    coins: config.dailyCheckinCoins || 3,
    description: `Daily check-in reward (${today})`,
  });
}

async function claimProfileCompletionReward(userId) {
  const config = await getRewardConfig();
  return claimIdempotentReward({
    userId,
    rewardType: 'profile_completion',
    claimKey: `profile_complete:${userId}`,
    coins: config.profileCompletionCoins || 15,
    description: 'Profile completion bonus',
  });
}

async function awardPromotionalReward({ userId, campaignCode, coins, adminId = null }) {
  const cleanCampaign = String(campaignCode || '').trim().toUpperCase();
  if (!cleanCampaign) throw new ValidationError('campaignCode is required');

  return claimIdempotentReward({
    userId,
    rewardType: 'promo_campaign',
    claimKey: `promo:${cleanCampaign}:${userId}`,
    coins: Number(coins),
    description: `Promotional campaign reward (${cleanCampaign})${adminId ? ' [admin]' : ''}`,
  });
}

async function getUserReferralStats(userId) {
  const [user, referrals, claims] = await Promise.all([
    User.findById(userId).select('referralCode').lean(),
    Referral.find({ referrerId: userId }).sort({ createdAt: -1 }).lean(),
    RewardClaim.find({ userId }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  if (!user) throw new NotFoundError('User not found');

  const rewardedCount = referrals.filter((r) => r.status === 'rewarded').length;
  const totalReferralCoins = referrals.reduce((sum, r) => sum + (r.rewardCoins || 0), 0);

  return {
    referralCode: user.referralCode,
    totalReferred: referrals.length,
    rewardedCount,
    totalReferralCoins,
    referrals,
    recentRewards: claims,
  };
}

async function listAllReferrals(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;

  const [items, total] = await Promise.all([
    Referral.find(filter)
      .populate('referrerId', 'telegramId username firstName referralCode')
      .populate('referredUserId', 'telegramId username firstName verificationStatus profileCompleted')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Referral.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function getReferralAnalyticsSummary() {
  const last24h = new Date(Date.now() - 86400000);
  const [statusCounts, topReferrers, recentBurst] = await Promise.all([
    Referral.aggregate([{ $group: { _id: '$status', count: { $sum: 1 }, coins: { $sum: '$rewardCoins' } } }]),
    Referral.aggregate([
      {
        $group: {
          _id: '$referrerId',
          totalReferred: { $sum: 1 },
          rewarded: {
            $sum: { $cond: [{ $eq: ['$status', 'rewarded'] }, 1, 0] },
          },
          totalCoins: { $sum: '$rewardCoins' },
        },
      },
      { $sort: { totalReferred: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          referrerId: '$_id',
          totalReferred: 1,
          rewarded: 1,
          totalCoins: 1,
          telegramId: '$user.telegramId',
          username: '$user.username',
          referralCode: '$user.referralCode',
          accountStatus: '$user.accountStatus',
        },
      },
    ]),
    Referral.aggregate([
      { $match: { createdAt: { $gte: last24h } } },
      { $group: { _id: '$referrerId', count24h: { $sum: 1 } } },
      { $match: { count24h: { $gte: 5 } } },
    ]),
  ]);

  const config = await getRewardConfig();
  return {
    config,
    statusCounts,
    topReferrers,
    flaggedHighVelocity: recentBurst,
  };
}

module.exports = {
  getRewardConfig,
  applyReferralCode,
  qualifyReferralIfEligible,
  claimDailyReward,
  claimProfileCompletionReward,
  awardPromotionalReward,
  getUserReferralStats,
  listAllReferrals,
  getReferralAnalyticsSummary,
};
