'use strict';

const { CURRENCY_TYPE, TRANSACTION_TYPE } = require('../../config/constants');
const { NotFoundError, ValidationError } = require('../../utils/AppError');
const { runInTransaction } = require('../../utils/transaction');
const { getRedisClient } = require('../../config/redis');
const { CoinPackage, CoinPricing } = require('./index');
const walletService = require('../wallet/wallet.service');

const PRICING_CACHE_TTL_SEC = 60;

async function listCoinPackages({ activeOnly = false } = {}) {
  const filter = activeOnly ? { isActive: true } : {};
  return CoinPackage.find(filter).sort({ sortOrder: 1, priceFiat: 1 }).lean();
}

async function createCoinPackage(payload) {
  return CoinPackage.create(payload);
}

async function updateCoinPackage(packageId, updates) {
  const pkg = await CoinPackage.findByIdAndUpdate(packageId, { $set: updates }, {
    new: true,
    runValidators: true,
  });
  if (!pkg) {
    throw new NotFoundError('Coin package not found');
  }
  return pkg;
}

async function deleteCoinPackage(packageId) {
  const pkg = await CoinPackage.findByIdAndUpdate(
    packageId,
    { $set: { isActive: false } },
    { new: true }
  );
  if (!pkg) {
    throw new NotFoundError('Coin package not found');
  }
  return pkg;
}

async function listCoinPricing() {
  return CoinPricing.find({}).sort({ actionKey: 1 }).lean();
}

async function upsertCoinPricing({ actionKey, label, coinCost, isActive = true, description = '', adminId = null }) {
  const normalizedKey = String(actionKey).trim().toLowerCase();
  const pricing = await CoinPricing.findOneAndUpdate(
    { actionKey: normalizedKey },
    {
      $set: {
        actionKey: normalizedKey,
        label,
        coinCost,
        isActive,
        description,
        updatedBy: adminId,
      },
    },
    { new: true, upsert: true, runValidators: true }
  );

  try {
    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      await redis.del(`pricing:${normalizedKey}`);
    }
  } catch {
    // Ignore cache invalidation errors if Redis is offline
  }

  return pricing;
}

async function getActionCost(actionKey) {
  const normalizedKey = String(actionKey).trim().toLowerCase();

  try {
    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      const cached = await redis.get(`pricing:${normalizedKey}`);
      if (cached !== null) {
        return JSON.parse(cached);
      }
    }
  } catch {
    // Proceed to DB lookup
  }

  const record = await CoinPricing.findOne({ actionKey: normalizedKey }).lean();
  if (!record) {
    throw new NotFoundError(`Coin pricing configuration missing for action: ${normalizedKey}`);
  }

  const result = {
    actionKey: record.actionKey,
    coinCost: record.isActive ? record.coinCost : 0,
    isActive: record.isActive,
    label: record.label,
  };

  try {
    const redis = getRedisClient();
    if (redis && redis.status === 'ready') {
      await redis.set(`pricing:${normalizedKey}`, JSON.stringify(result), 'EX', PRICING_CACHE_TTL_SEC);
    }
  } catch {
    // Ignore cache errors
  }

  return result;
}

async function purchasePackageWithFiat({ userId, packageId, idempotencyKey }) {
  const pkg = await CoinPackage.findById(packageId);
  if (!pkg || !pkg.isActive) {
    throw new NotFoundError('Active coin package not found');
  }

  const totalCoins = pkg.coins + (pkg.bonusCoins || 0);
  if (totalCoins <= 0) {
    throw new ValidationError('Invalid coin package total');
  }

  const baseKey = idempotencyKey || `pkg_fiat:${userId}:${packageId}:${Date.now()}`;

  return runInTransaction(async (session) => {
    const debitResult = await walletService.debitWallet({
      userId,
      currencyType: CURRENCY_TYPE.FIAT,
      amount: pkg.priceFiat,
      type: TRANSACTION_TYPE.DEBIT,
      idempotencyKey: `${baseKey}:fiat`,
      referenceType: 'coin_package',
      referenceId: String(pkg._id),
      description: `Purchased ${pkg.name} (${totalCoins} coins) using fiat balance`,
      metadata: { packageId: String(pkg._id), packageSlug: pkg.slug },
      session,
    });

    const creditResult = await walletService.creditWallet({
      userId,
      currencyType: CURRENCY_TYPE.COIN,
      amount: totalCoins,
      type: TRANSACTION_TYPE.PURCHASE,
      idempotencyKey: `${baseKey}:coins`,
      referenceType: 'coin_package',
      referenceId: String(pkg._id),
      description: `Credited ${totalCoins} coins from ${pkg.name}`,
      metadata: {
        packageId: String(pkg._id),
        baseCoins: pkg.coins,
        bonusCoins: pkg.bonusCoins,
      },
      session,
    });

    return {
      package: pkg,
      wallet: creditResult.wallet,
      fiatTransaction: debitResult.transaction,
      coinTransaction: creditResult.transaction,
      idempotentReplay: debitResult.idempotentReplay && creditResult.idempotentReplay,
    };
  });
}

module.exports = {
  listCoinPackages,
  createCoinPackage,
  updateCoinPackage,
  deleteCoinPackage,
  listCoinPricing,
  upsertCoinPricing,
  getActionCost,
  purchasePackageWithFiat,
};
