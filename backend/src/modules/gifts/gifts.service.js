'use strict';

const {
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  NOTIFICATION_TYPE,
  ACCOUNT_STATUS,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/AppError');
const { runInTransaction } = require('../../utils/transaction');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { Gift, GiftTransaction } = require('./index');
const { User } = require('../users');
const usersService = require('../users/users.service');
const moderationService = require('../moderation/moderation.service');
const walletService = require('../wallet/wallet.service');
const notificationsService = require('../notifications/notifications.service');

async function listGifts({ activeOnly = false } = {}) {
  const filter = activeOnly ? { isActive: true } : {};
  return Gift.find(filter).sort({ sortOrder: 1, coinPrice: 1 }).lean();
}

async function createGift(payload) {
  return Gift.create(payload);
}

async function updateGift(giftId, updates) {
  const gift = await Gift.findByIdAndUpdate(
    giftId,
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!gift) throw new NotFoundError('Gift not found');
  return gift;
}

async function sendGift({ senderId, recipientId, giftId, message = '', idempotencyKey = null }) {
  if (String(senderId) === String(recipientId)) {
    throw new ValidationError('You cannot send a gift to yourself');
  }

  await usersService.assertDatingEligible(senderId);

  const blocked = await moderationService.isBlockedBetween(senderId, recipientId);
  if (blocked) {
    throw new AuthorizationError('Cannot send gifts to a blocked user');
  }

  const [recipient, gift] = await Promise.all([
    User.findById(recipientId).lean(),
    Gift.findById(giftId).lean(),
  ]);

  if (!recipient || recipient.accountStatus !== ACCOUNT_STATUS.ACTIVE) {
    throw new NotFoundError('Recipient user is not active');
  }
  if (recipient.privacySettings?.allowGifts === false) {
    throw new AuthorizationError('Recipient is not accepting virtual gifts');
  }
  if (!gift || !gift.isActive) {
    throw new NotFoundError('Virtual gift is not available');
  }

  const key = idempotencyKey || `gift:${senderId}:${recipientId}:${giftId}:${Date.now()}`;

  const result = await runInTransaction(async (session) => {
    const debitResult = await walletService.debitWallet({
      userId: senderId,
      currencyType: CURRENCY_TYPE.COIN,
      amount: gift.coinPrice,
      type: TRANSACTION_TYPE.GIFT_PURCHASE,
      idempotencyKey: key,
      referenceType: 'gift',
      referenceId: String(gift._id),
      description: `Sent virtual gift "${gift.name}"`,
      metadata: { recipientId: String(recipientId), giftId: String(gift._id) },
      session,
    });

    if (debitResult.idempotentReplay) {
      const existingGiftTx = await GiftTransaction.findOne({
        transactionId: debitResult.transaction._id,
      }).session(session || null);
      return {
        giftTransaction: existingGiftTx,
        wallet: debitResult.wallet,
        idempotentReplay: true,
      };
    }

    const [giftTransaction] = await GiftTransaction.create(
      [
        {
          giftId: gift._id,
          senderId,
          recipientId,
          coinPrice: gift.coinPrice,
          message: String(message || '').trim(),
          transactionId: debitResult.transaction._id,
        },
      ],
      session ? { session } : undefined
    );

    return {
      giftTransaction,
      wallet: debitResult.wallet,
      idempotentReplay: false,
    };
  });

  if (!result.idempotentReplay) {
    await notificationsService.notifyUser({
      userId: recipientId,
      type: NOTIFICATION_TYPE.GIFT,
      title: `You received a ${gift.name}!`,
      body: message
        ? `Someone sent you a ${gift.emoji || ''} ${gift.name}: "${message}"`
        : `Someone sent you a ${gift.emoji || ''} ${gift.name}!`,
      data: { giftId: String(gift._id), giftTransactionId: String(result.giftTransaction._id) },
    });
  }

  return result;
}

async function listUserGiftHistory(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const direction = query.direction === 'sent' ? 'senderId' : 'recipientId';
  const filter = { [direction]: userId };

  const [items, total] = await Promise.all([
    GiftTransaction.find(filter)
      .populate('giftId', 'name slug emoji imageUrl coinPrice')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    GiftTransaction.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

module.exports = {
  listGifts,
  createGift,
  updateGift,
  sendGift,
  listUserGiftHistory,
};
