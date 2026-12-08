'use strict';

const {
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  TRANSACTION_STATUS,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
  InsufficientBalanceError,
  ConflictError,
} = require('../../utils/AppError');
const { runInTransaction } = require('../../utils/transaction');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const Wallet = require('./wallet.model');
const { Transaction } = require('../transactions');

function roundFiat(value) {
  return Math.round(Number(value) * 100) / 100;
}

function validateAmount(amount, currencyType) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    throw new ValidationError('Amount must be a positive number');
  }
  if (currencyType === CURRENCY_TYPE.COIN) {
    if (!Number.isInteger(num)) {
      throw new ValidationError('Coin amount must be a whole integer');
    }
    return num;
  }
  const rounded = roundFiat(num);
  if (rounded <= 0) {
    throw new ValidationError('Fiat amount must be at least 0.01');
  }
  return rounded;
}

async function getOrCreateWallet(userId, session = null) {
  const opts = { new: true, upsert: true, setDefaultsOnInsert: true };
  if (session) opts.session = session;

  return Wallet.findOneAndUpdate(
    { userId },
    { $setOnInsert: { userId } },
    opts
  );
}

async function getWalletSummary(userId) {
  const wallet = await getOrCreateWallet(userId);
  return wallet;
}

async function creditWallet({
  userId,
  currencyType,
  amount,
  type = TRANSACTION_TYPE.CREDIT,
  idempotencyKey = null,
  referenceType = null,
  referenceId = null,
  description = '',
  performedBy = null,
  metadata = {},
  session: externalSession = null,
}) {
  if (!Object.values(CURRENCY_TYPE).includes(currencyType)) {
    throw new ValidationError('Invalid currency type');
  }
  const cleanAmount = validateAmount(amount, currencyType);

  const execute = async (session) => {
    if (idempotencyKey) {
      const existing = await Transaction.findOne({ idempotencyKey }).session(session || null);
      if (existing) {
        const wallet = await getOrCreateWallet(userId, session);
        return { wallet, transaction: existing, idempotentReplay: true };
      }
    }

    const ensured = await getOrCreateWallet(userId, session);
    if (ensured.isFrozen) {
      throw new AuthorizationError('Wallet is currently frozen', 'WALLET_FROZEN');
    }

    const balanceField = currencyType === CURRENCY_TYPE.COIN ? 'coinBalance' : 'fiatBalance';
    const incPayload = { [balanceField]: cleanAmount };
    if (currencyType === CURRENCY_TYPE.COIN) {
      if (type === TRANSACTION_TYPE.PURCHASE) {
        incPayload.totalPurchasedCoins = cleanAmount;
      } else if (type === TRANSACTION_TYPE.REWARD) {
        incPayload.totalEarnedCoins = cleanAmount;
      }
    }

    const updateOpts = { new: true };
    if (session) updateOpts.session = session;

    const updatedWallet = await Wallet.findOneAndUpdate(
      { _id: ensured._id, isFrozen: false },
      { $inc: incPayload },
      updateOpts
    );

    if (!updatedWallet) {
      throw new AuthorizationError('Unable to credit frozen or missing wallet', 'WALLET_FROZEN');
    }

    const balanceAfter =
      currencyType === CURRENCY_TYPE.COIN
        ? updatedWallet.coinBalance
        : roundFiat(updatedWallet.fiatBalance);
    const balanceBefore =
      currencyType === CURRENCY_TYPE.COIN
        ? balanceAfter - cleanAmount
        : roundFiat(balanceAfter - cleanAmount);

    const txDoc = {
      userId,
      walletId: updatedWallet._id,
      type,
      currencyType,
      amount: cleanAmount,
      balanceBefore,
      balanceAfter,
      status: TRANSACTION_STATUS.COMPLETED,
      referenceType,
      referenceId: referenceId ? String(referenceId) : null,
      description,
      performedBy,
      metadata,
    };
    if (idempotencyKey) {
      txDoc.idempotencyKey = idempotencyKey;
    }

    try {
      const [transaction] = await Transaction.create([txDoc], session ? { session } : undefined);
      return { wallet: updatedWallet, transaction, idempotentReplay: false };
    } catch (err) {
      if (err.code === 11000 && idempotencyKey) {
        if (!session) {
          const rollbackInc = {};
          for (const [k, v] of Object.entries(incPayload)) {
            rollbackInc[k] = -v;
          }
          await Wallet.updateOne({ _id: updatedWallet._id }, { $inc: rollbackInc });
        }
        const existing = await Transaction.findOne({ idempotencyKey }).session(session || null);
        const currentWallet = await getOrCreateWallet(userId, session);
        return { wallet: currentWallet, transaction: existing, idempotentReplay: true };
      }
      throw err;
    }
  };

  if (externalSession) {
    return execute(externalSession);
  }
  return runInTransaction(execute);
}

async function debitWallet({
  userId,
  currencyType,
  amount,
  type = TRANSACTION_TYPE.DEBIT,
  idempotencyKey = null,
  referenceType = null,
  referenceId = null,
  description = '',
  performedBy = null,
  metadata = {},
  session: externalSession = null,
}) {
  if (!Object.values(CURRENCY_TYPE).includes(currencyType)) {
    throw new ValidationError('Invalid currency type');
  }
  const cleanAmount = validateAmount(amount, currencyType);

  const execute = async (session) => {
    if (idempotencyKey) {
      const existing = await Transaction.findOne({ idempotencyKey }).session(session || null);
      if (existing) {
        const wallet = await getOrCreateWallet(userId, session);
        return { wallet, transaction: existing, idempotentReplay: true };
      }
    }

    const ensured = await getOrCreateWallet(userId, session);
    if (ensured.isFrozen) {
      throw new AuthorizationError('Wallet is currently frozen', 'WALLET_FROZEN');
    }

    const balanceField = currencyType === CURRENCY_TYPE.COIN ? 'coinBalance' : 'fiatBalance';
    const incPayload = { [balanceField]: -cleanAmount };
    if (
      currencyType === CURRENCY_TYPE.COIN &&
      [
        TRANSACTION_TYPE.DEBIT,
        TRANSACTION_TYPE.GIFT_PURCHASE,
        TRANSACTION_TYPE.SUBSCRIPTION_PAYMENT,
      ].includes(type)
    ) {
      incPayload.totalSpentCoins = cleanAmount;
    }

    const updateOpts = { new: true };
    if (session) updateOpts.session = session;

    const updatedWallet = await Wallet.findOneAndUpdate(
      {
        _id: ensured._id,
        isFrozen: false,
        [balanceField]: { $gte: cleanAmount },
      },
      { $inc: incPayload },
      updateOpts
    );

    if (!updatedWallet) {
      const fresh = await Wallet.findById(ensured._id).session(session || null);
      if (fresh && fresh.isFrozen) {
        throw new AuthorizationError('Wallet is currently frozen', 'WALLET_FROZEN');
      }
      throw new InsufficientBalanceError(
        `Insufficient ${currencyType} balance for this operation`,
        {
          required: cleanAmount,
          available: fresh ? fresh[balanceField] : 0,
          currencyType,
        }
      );
    }

    const balanceAfter =
      currencyType === CURRENCY_TYPE.COIN
        ? updatedWallet.coinBalance
        : roundFiat(updatedWallet.fiatBalance);
    const balanceBefore =
      currencyType === CURRENCY_TYPE.COIN
        ? balanceAfter + cleanAmount
        : roundFiat(balanceAfter + cleanAmount);

    const txDoc = {
      userId,
      walletId: updatedWallet._id,
      type,
      currencyType,
      amount: cleanAmount,
      balanceBefore,
      balanceAfter,
      status: TRANSACTION_STATUS.COMPLETED,
      referenceType,
      referenceId: referenceId ? String(referenceId) : null,
      description,
      performedBy,
      metadata,
    };
    if (idempotencyKey) {
      txDoc.idempotencyKey = idempotencyKey;
    }

    try {
      const [transaction] = await Transaction.create([txDoc], session ? { session } : undefined);
      return { wallet: updatedWallet, transaction, idempotentReplay: false };
    } catch (err) {
      if (err.code === 11000 && idempotencyKey) {
        if (!session) {
          const rollbackInc = {};
          for (const [k, v] of Object.entries(incPayload)) {
            rollbackInc[k] = -v;
          }
          await Wallet.updateOne({ _id: updatedWallet._id }, { $inc: rollbackInc });
        }
        const existing = await Transaction.findOne({ idempotencyKey }).session(session || null);
        const currentWallet = await getOrCreateWallet(userId, session);
        return { wallet: currentWallet, transaction: existing, idempotentReplay: true };
      }
      throw err;
    }
  };

  if (externalSession) {
    return execute(externalSession);
  }
  return runInTransaction(execute);
}

async function refundTransaction({
  transactionId,
  idempotencyKey = null,
  reason = 'Transaction refund',
  performedBy = null,
}) {
  const original = await Transaction.findById(transactionId);
  if (!original) {
    throw new NotFoundError('Original transaction not found');
  }
  if (
    ![
      TRANSACTION_TYPE.DEBIT,
      TRANSACTION_TYPE.GIFT_PURCHASE,
      TRANSACTION_TYPE.SUBSCRIPTION_PAYMENT,
    ].includes(original.type)
  ) {
    throw new ValidationError('Only debit transactions can be refunded');
  }

  const effectiveKey = idempotencyKey || `refund:${original._id}`;
  return creditWallet({
    userId: original.userId,
    currencyType: original.currencyType,
    amount: original.amount,
    type: TRANSACTION_TYPE.REFUND,
    idempotencyKey: effectiveKey,
    referenceType: 'refund',
    referenceId: String(original._id),
    description: reason,
    performedBy,
    metadata: { refundedTransactionId: String(original._id) },
  });
}

async function adminAdjustWallet({
  userId,
  currencyType,
  delta,
  reason,
  adminId,
  idempotencyKey = null,
}) {
  if (!reason || String(reason).trim().length < 3) {
    throw new ValidationError('Administrative adjustment requires an explanatory reason');
  }
  const numDelta = Number(delta);
  if (!Number.isFinite(numDelta) || numDelta === 0) {
    throw new ValidationError('Adjustment delta must be a non-zero number');
  }

  if (numDelta > 0) {
    return creditWallet({
      userId,
      currencyType,
      amount: numDelta,
      type: TRANSACTION_TYPE.ADMIN_ADJUSTMENT,
      idempotencyKey,
      referenceType: 'admin_adjustment',
      description: String(reason).trim(),
      performedBy: adminId,
      metadata: { direction: 'credit' },
    });
  }

  return debitWallet({
    userId,
    currencyType,
    amount: Math.abs(numDelta),
    type: TRANSACTION_TYPE.ADMIN_ADJUSTMENT,
    idempotencyKey,
    referenceType: 'admin_adjustment',
    description: String(reason).trim(),
    performedBy: adminId,
    metadata: { direction: 'debit' },
  });
}

async function setWalletFrozen(userId, isFrozen) {
  const wallet = await getOrCreateWallet(userId);
  wallet.isFrozen = Boolean(isFrozen);
  await wallet.save();
  return wallet;
}

async function getLedgerHistory(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { userId };
  if (query.type) filter.type = query.type;
  if (query.currencyType) filter.currencyType = query.currencyType;

  const [items, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Transaction.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function listWallets(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.isFrozen !== undefined) {
    filter.isFrozen = query.isFrozen === true || query.isFrozen === 'true';
  }

  const [items, total] = await Promise.all([
    Wallet.find(filter)
      .populate('userId', 'telegramId username firstName accountStatus isVip')
      .sort({ updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Wallet.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function listAllTransactions(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.userId) filter.userId = query.userId;
  if (query.type) filter.type = query.type;
  if (query.currencyType) filter.currencyType = query.currencyType;

  const [items, total] = await Promise.all([
    Transaction.find(filter)
      .populate('userId', 'telegramId username firstName')
      .populate('performedBy', 'email name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

module.exports = {
  getOrCreateWallet,
  getWalletSummary,
  creditWallet,
  debitWallet,
  refundTransaction,
  adminAdjustWallet,
  setWalletFrozen,
  getLedgerHistory,
  listWallets,
  listAllTransactions,
  ConflictError,
};
