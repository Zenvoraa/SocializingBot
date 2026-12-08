'use strict';

const bcrypt = require('bcryptjs');
const { env } = require('../config/env');
const { ADMIN_ROLES } = require('../config/constants');
const { logger } = require('../config/logger');
const { AdminUser, PlatformSetting, User } = require('../modules/users');
const { CoinPackage, CoinPricing } = require('../modules/coins');
const { SubscriptionPlan } = require('../modules/subscriptions');
const { Gift } = require('../modules/gifts');

const DEFAULT_COIN_PACKAGES = [
  { name: 'Basic', slug: 'basic', coins: 100, bonusCoins: 0, priceFiat: 4.99, sortOrder: 1, description: 'Starter coin pack' },
  { name: 'Standard', slug: 'standard', coins: 250, bonusCoins: 25, priceFiat: 9.99, sortOrder: 2, description: 'Popular everyday pack' },
  { name: 'Premium', slug: 'premium', coins: 600, bonusCoins: 90, priceFiat: 19.99, sortOrder: 3, description: 'Best value for active matchers' },
  { name: 'Ultimate', slug: 'ultimate', coins: 1500, bonusCoins: 300, priceFiat: 44.99, sortOrder: 4, description: 'Maximum coin bundle' },
];

const DEFAULT_COIN_PRICING = [
  { actionKey: 'random_chat_connect', label: 'Successful Random Connection', coinCost: 2, description: 'Charged only after successful random chat pairing' },
  { actionKey: 'special_intro_request', label: 'Special Introduction Request', coinCost: 3, description: 'Highlighted direct match request' },
  { actionKey: 'profile_boost', label: 'Profile Boost (24h)', coinCost: 5, description: 'Boosts profile visibility in discovery for 24 hours' },
  { actionKey: 'extra_discovery', label: 'Additional Discovery Pack', coinCost: 5, description: 'Unlocks additional daily profile discovery quota' },
];

const DEFAULT_SUBSCRIPTION_PLANS = [
  {
    name: 'VIP Monthly',
    slug: 'vip-monthly',
    durationDays: 30,
    priceCoins: 200,
    priceFiat: 9.99,
    benefits: {
      extraDiscoveryLimit: 100,
      advancedFilters: true,
      dailyMatchLimit: 50,
      vipBadge: true,
      priorityVisibility: true,
    },
    description: '30 days of VIP matchmaking & discovery benefits',
  },
  {
    name: 'VIP Quarterly',
    slug: 'vip-quarterly',
    durationDays: 90,
    priceCoins: 500,
    priceFiat: 24.99,
    benefits: {
      extraDiscoveryLimit: 200,
      advancedFilters: true,
      dailyMatchLimit: 100,
      vipBadge: true,
      priorityVisibility: true,
    },
    description: '90 days of VIP benefits at discounted rate',
  },
];

const DEFAULT_GIFTS = [
  { name: 'Rose', slug: 'rose', emoji: '🌹', imageUrl: '/gifts/rose.png', coinPrice: 5, sortOrder: 1, description: 'A classic red rose' },
  { name: 'Heart', slug: 'heart', emoji: '❤️', imageUrl: '/gifts/heart.png', coinPrice: 10, sortOrder: 2, description: 'Show genuine appreciation' },
  { name: 'Bouquet', slug: 'bouquet', emoji: '💐', imageUrl: '/gifts/bouquet.png', coinPrice: 25, sortOrder: 3, description: 'A vibrant flower bouquet' },
  { name: 'Star', slug: 'star', emoji: '🌟', imageUrl: '/gifts/star.png', coinPrice: 50, sortOrder: 4, description: 'Shine bright in someone’s inbox' },
  { name: 'Diamond', slug: 'diamond', emoji: '💎', imageUrl: '/gifts/diamond.png', coinPrice: 150, sortOrder: 5, description: 'Exclusive luxury virtual gift' },
];

const DEFAULT_SETTINGS = [
  {
    key: 'bank_account_details',
    category: 'payment',
    value: {
      bankName: 'Demo National Bank',
      accountHolder: 'PulseMatch Operations Ltd',
      accountNumber: '0000-1111-2222-3333',
      iban: 'XX000000000000000000',
    },
    description: 'Manual bank transfer destination shown to users',
  },
  {
    key: 'payment_instructions',
    category: 'payment',
    value: 'Transfer the exact package amount to the listed bank account, then submit your transfer reference number and receipt screenshot.',
    description: 'Instructions displayed during manual bank transfer submission',
  },
  {
    key: 'referral_rewards',
    category: 'referrals',
    value: {
      referrerBonusCoins: 20,
      referredBonusCoins: 10,
      dailyCheckinCoins: 3,
      profileCompletionCoins: 15,
      maxReferralsPerDay: 10,
    },
    description: 'Configurable referral and reward coin payouts',
  },
  {
    key: 'matching_config',
    category: 'platform',
    value: {
      freeDailyDiscoveryLimit: 20,
      vipDailyDiscoveryLimit: 100,
      weightSharedInterest: 15,
      weightSameCity: 20,
      weightRecentActivity: 15,
      weightBoosted: 25,
      randomChatQueueTtlSec: 120,
    },
    description: 'Smart matchmaking scoring weights and discovery limits',
  },
];

async function seedDefaults() {
  for (const pkg of DEFAULT_COIN_PACKAGES) {
    await CoinPackage.updateOne({ slug: pkg.slug }, { $setOnInsert: pkg }, { upsert: true });
  }

  for (const pricing of DEFAULT_COIN_PRICING) {
    await CoinPricing.updateOne(
      { actionKey: pricing.actionKey },
      { $setOnInsert: pricing },
      { upsert: true }
    );
  }

  for (const plan of DEFAULT_SUBSCRIPTION_PLANS) {
    await SubscriptionPlan.updateOne({ slug: plan.slug }, { $setOnInsert: plan }, { upsert: true });
  }

  for (const gift of DEFAULT_GIFTS) {
    await Gift.updateOne({ slug: gift.slug }, { $setOnInsert: gift }, { upsert: true });
  }

  for (const setting of DEFAULT_SETTINGS) {
    await PlatformSetting.updateOne(
      { key: setting.key },
      { $setOnInsert: setting },
      { upsert: true }
    );
  }

  const ownerTelegramId = String(env.telegram.mainOwnerId);
  const ownerUser = await User.findOne({ telegramId: ownerTelegramId }).lean();
  let existingOwner = await AdminUser.findOne({ telegramId: ownerTelegramId });
  if (!existingOwner) {
    existingOwner = await AdminUser.findOne({ email: env.adminSeed.email });
  }

  if (!existingOwner) {
    const passwordHash = await bcrypt.hash(env.adminSeed.password, env.security.bcryptRounds);
    existingOwner = await AdminUser.create({
      email: env.adminSeed.email,
      name: ownerUser ? [ownerUser.firstName, ownerUser.lastName].filter(Boolean).join(' ') || 'Main Owner' : 'Main Owner',
      passwordHash,
      telegramId: ownerTelegramId,
      telegramUsername: ownerUser?.username || null,
      role: ADMIN_ROLES.SUPER_ADMIN,
      isMainOwner: true,
      isActive: true,
    });
    logger.info('Seeded permanent Main Owner account', { telegramId: ownerTelegramId, email: env.adminSeed.email });
  } else {
    existingOwner.telegramId = ownerTelegramId;
    existingOwner.telegramUsername = ownerUser?.username || existingOwner.telegramUsername || null;
    existingOwner.role = ADMIN_ROLES.SUPER_ADMIN;
    existingOwner.isMainOwner = true;
    existingOwner.isActive = true;
    await existingOwner.save();
  }

  await AdminUser.updateMany(
    { _id: { $ne: existingOwner._id }, role: ADMIN_ROLES.SUPER_ADMIN },
    { $set: { role: ADMIN_ROLES.ADMIN } }
  );
}

module.exports = {
  seedDefaults,
};
