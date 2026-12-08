'use strict';

const {
  PAYMENT_STATUS,
  PAYMENT_METHOD,
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  ConflictError,
} = require('../../utils/AppError');
const { sha256 } = require('../../utils/crypto');
const { runInTransaction } = require('../../utils/transaction');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const Payment = require('./payment.model');
const { CoinPackage } = require('../coins');
const { PlatformSetting } = require('../users');
const walletService = require('../wallet/wallet.service');
const moderationService = require('../moderation/moderation.service');
const notificationsService = require('../notifications/notifications.service');
const { NOTIFICATION_TYPE } = require('../../config/constants');

async function getBankTransferInstructions() {
  const settings = await PlatformSetting.find({
    key: { $in: ['bank_account_details', 'payment_instructions'] },
  }).lean();

  const map = {};
  for (const item of settings) {
    map[item.key] = item.value;
  }

  return {
    bankAccount: map.bank_account_details || {
      bankName: 'Configure bank name in Admin Settings',
      accountHolder: 'Configure account holder',
      accountNumber: 'Configure account number / IBAN',
    },
    instructions:
      map.payment_instructions ||
      'Transfer the exact amount and upload your transaction reference number and receipt proof for verification.',
  };
}

async function createManualPaymentRequest({
  userId,
  packageId = null,
  amountFiat,
  currency = 'USD',
  referenceNumber,
  proofFileId = null,
  proofUrl = null,
  bankName = '',
  senderAccountName = '',
  idempotencyKey = null,
}) {
  const cleanRef = String(referenceNumber || '').trim();
  if (cleanRef.length < 4) {
    throw new ValidationError('A valid bank transfer reference number is required');
  }

  if (idempotencyKey) {
    const existingByKey = await Payment.findOne({ idempotencyKey }).lean();
    if (existingByKey) {
      return { payment: existingByKey, idempotentReplay: true };
    }
  }

  let resolvedAmount = Number(amountFiat);
  let coinsToCredit = 0;

  if (packageId) {
    const pkg = await CoinPackage.findById(packageId).lean();
    if (!pkg || !pkg.isActive) {
      throw new NotFoundError('Selected coin package is not available');
    }
    resolvedAmount = pkg.priceFiat;
    coinsToCredit = pkg.coins + (pkg.bonusCoins || 0);
  } else if (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0) {
    throw new ValidationError('Payment amount must be greater than zero');
  }

  const duplicateRef = await Payment.findOne({
    referenceNumber: cleanRef,
    status: { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.APPROVED] },
  }).lean();

  if (duplicateRef) {
    throw new ConflictError(
      'This payment reference number has already been submitted',
      'DUPLICATE_PAYMENT_REFERENCE'
    );
  }

  const proofSource = proofFileId || proofUrl;
  const proofHash = proofSource ? sha256(proofSource) : null;
  if (proofHash) {
    const duplicateProof = await Payment.findOne({
      proofHash,
      status: { $in: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.APPROVED] },
    }).lean();
    if (duplicateProof) {
      throw new ConflictError(
        'Duplicate payment proof detected; please submit a unique transaction receipt',
        'DUPLICATE_PAYMENT_PROOF'
      );
    }
  }

  // Note: NEVER automatically credit wallet on screenshot upload or creation.
  const payment = await Payment.create({
    userId,
    packageId,
    method: PAYMENT_METHOD.MANUAL_BANK_TRANSFER,
    amountFiat: Math.round(resolvedAmount * 100) / 100,
    currency: String(currency || 'USD').toUpperCase(),
    coinsToCredit,
    referenceNumber: cleanRef,
    proofFileId,
    proofUrl,
    proofHash,
    bankName,
    senderAccountName,
    status: PAYMENT_STATUS.PENDING,
    ...(idempotencyKey ? { idempotencyKey } : {}),
  });

  await notificationsService.notifyAdmins({
    title: 'New Manual Payment Request',
    body: `Ref: ${payment.referenceNumber} | Amount: ${payment.amountFiat} ${payment.currency} | Coins: ${payment.coinsToCredit}`,
    data: { paymentId: String(payment._id), userId: String(payment.userId) },
  });

  return { payment, idempotentReplay: false };
}

async function getPaymentById(paymentId) {
  const payment = await Payment.findById(paymentId)
    .populate('userId', 'telegramId username firstName')
    .populate('packageId', 'name coins bonusCoins priceFiat')
    .populate('reviewedBy', 'email name role')
    .lean();
  if (!payment) {
    throw new NotFoundError('Payment request not found');
  }
  return payment;
}

async function approvePayment({ paymentId, adminId, adminNotes = '' }) {
  const result = await runInTransaction(async (session) => {
    const updateOpts = { new: true };
    if (session) updateOpts.session = session;

    const payment = await Payment.findOneAndUpdate(
      { _id: paymentId, status: PAYMENT_STATUS.PENDING },
      {
        $set: {
          status: PAYMENT_STATUS.APPROVED,
          reviewedBy: adminId,
          reviewedAt: new Date(),
          adminNotes,
        },
      },
      updateOpts
    );

    if (!payment) {
      const existing = await Payment.findById(paymentId).session(session || null);
      if (!existing) {
        throw new NotFoundError('Payment request not found');
      }
      throw new ConflictError(`Payment has already been ${existing.status}`, 'PAYMENT_ALREADY_REVIEWED');
    }

    const creditAsCoins = payment.coinsToCredit > 0;
    const creditResult = await walletService.creditWallet({
      userId: payment.userId,
      currencyType: creditAsCoins ? CURRENCY_TYPE.COIN : CURRENCY_TYPE.FIAT,
      amount: creditAsCoins ? payment.coinsToCredit : payment.amountFiat,
      type: creditAsCoins ? TRANSACTION_TYPE.PURCHASE : TRANSACTION_TYPE.CREDIT,
      idempotencyKey: `payment_approve:${payment._id}`,
      referenceType: 'payment',
      referenceId: String(payment._id),
      description: creditAsCoins
        ? `Manual bank transfer approved (${payment.coinsToCredit} coins)`
        : `Manual bank transfer approved (${payment.amountFiat} ${payment.currency})`,
      performedBy: adminId,
      metadata: {
        paymentReference: payment.referenceNumber,
        amountFiat: payment.amountFiat,
        currency: payment.currency,
      },
      session,
    });

    payment.creditedTransactionId = creditResult.transaction._id;
    await payment.save(session ? { session } : undefined);

    return {
      payment,
      wallet: creditResult.wallet,
      transaction: creditResult.transaction,
    };
  });

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'payment.approve',
    targetType: 'Payment',
    targetId: String(result.payment._id),
    details: {
      userId: String(result.payment.userId),
      amountFiat: result.payment.amountFiat,
      coinsToCredit: result.payment.coinsToCredit,
      referenceNumber: result.payment.referenceNumber,
    },
  });

  await notificationsService.notifyUser({
    userId: result.payment.userId,
    type: NOTIFICATION_TYPE.PAYMENT,
    title: 'Payment Approved',
    body:
      result.payment.coinsToCredit > 0
        ? `Your payment (${result.payment.referenceNumber}) was verified and ${result.payment.coinsToCredit} coins were added to your wallet.`
        : `Your payment (${result.payment.referenceNumber}) of ${result.payment.amountFiat} ${result.payment.currency} was approved.`,
    data: { paymentId: String(result.payment._id) },
  });

  return result;
}

async function rejectPayment({ paymentId, adminId, rejectionReason, adminNotes = '' }) {
  if (!rejectionReason || String(rejectionReason).trim().length < 3) {
    throw new ValidationError('A rejection reason is required');
  }

  const payment = await Payment.findOneAndUpdate(
    { _id: paymentId, status: PAYMENT_STATUS.PENDING },
    {
      $set: {
        status: PAYMENT_STATUS.REJECTED,
        reviewedBy: adminId,
        reviewedAt: new Date(),
        rejectionReason: String(rejectionReason).trim(),
        adminNotes,
      },
    },
    { new: true }
  );

  if (!payment) {
    const existing = await Payment.findById(paymentId);
    if (!existing) {
      throw new NotFoundError('Payment request not found');
    }
    throw new ConflictError(`Payment has already been ${existing.status}`, 'PAYMENT_ALREADY_REVIEWED');
  }

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'payment.reject',
    targetType: 'Payment',
    targetId: String(payment._id),
    details: {
      userId: String(payment.userId),
      rejectionReason: payment.rejectionReason,
      referenceNumber: payment.referenceNumber,
    },
  });

  await notificationsService.notifyUser({
    userId: payment.userId,
    type: NOTIFICATION_TYPE.PAYMENT,
    title: 'Payment Rejected',
    body: `Your payment (${payment.referenceNumber}) could not be verified: ${payment.rejectionReason}`,
    data: { paymentId: String(payment._id) },
  });

  return payment;
}

async function listPayments(query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  if (query.status) filter.status = query.status;
  if (query.userId) filter.userId = query.userId;
  if (query.startDate || query.endDate) {
    filter.createdAt = {};
    if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
    if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
  }

  const [items, total] = await Promise.all([
    Payment.find(filter)
      .populate('userId', 'telegramId username firstName')
      .populate('packageId', 'name coins bonusCoins priceFiat')
      .populate('reviewedBy', 'email name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payment.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

module.exports = {
  getBankTransferInstructions,
  createManualPaymentRequest,
  getPaymentById,
  approvePayment,
  rejectPayment,
  listPayments,
};
