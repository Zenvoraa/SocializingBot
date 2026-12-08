'use strict';

const express = require('express');
const Joi = require('joi');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middlewares/validate');
const {
  authenticateUser,
  signUserToken,
  authenticatePlatformBootstrap,
} = require('../middlewares/auth');
const {
  GENDER,
  PREFERRED_GENDER,
  MESSAGE_TYPE,
  REPORT_REASON,
  MIN_ADULT_AGE,
  MAX_ALLOWED_AGE,
} = require('../config/constants');
const usersService = require('../modules/users/users.service');
const profilesService = require('../modules/profiles/profiles.service');
const matchingService = require('../modules/matching/matching.service');
const randomChatService = require('../modules/random-chat/randomChat.service');
const messagingService = require('../modules/messaging/messaging.service');
const walletService = require('../modules/wallet/wallet.service');
const coinsService = require('../modules/coins/coins.service');
const paymentsService = require('../modules/payments/payments.service');
const subscriptionsService = require('../modules/subscriptions/subscriptions.service');
const giftsService = require('../modules/gifts/gifts.service');
const referralsService = require('../modules/referrals/referrals.service');
const notificationsService = require('../modules/notifications/notifications.service');
const moderationService = require('../modules/moderation/moderation.service');

const router = express.Router();

// Onboarding / Telegram session issue
router.post(
  '/users/register',
  authenticatePlatformBootstrap,
  validate(
    Joi.object({
      telegramId: Joi.string().trim().required(),
      username: Joi.string().allow(null, '').optional(),
      firstName: Joi.string().allow(null, '').optional(),
      lastName: Joi.string().allow(null, '').optional(),
      languageCode: Joi.string().default('en'),
      referralCode: Joi.string().allow(null, '').optional(),
      initData: Joi.string().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const { user, isNewUser } = await usersService.registerOrFetchTelegramUser(req.body);
    const token = signUserToken(user);
    res.status(isNewUser ? 201 : 200).json({
      success: true,
      data: { user, isNewUser, token },
    });
  })
);

router.use(authenticateUser);

router.post(
  '/users/consent',
  validate(
    Joi.object({
      termsAccepted: Joi.boolean().valid(true).required(),
      isAdultConfirmed: Joi.boolean().valid(true).required(),
      age: Joi.number().integer().min(MIN_ADULT_AGE).max(MAX_ALLOWED_AGE).optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const user = await usersService.acceptTermsAndConfirmAdult({
      userId: req.user.sub,
      ...req.body,
    });
    res.json({ success: true, data: user });
  })
);

router.put(
  '/users/privacy',
  validate(
    Joi.object({
      hideOnlineStatus: Joi.boolean(),
      allowDirectMessages: Joi.boolean(),
      allowGifts: Joi.boolean(),
      showCity: Joi.boolean(),
    }).min(1)
  ),
  asyncHandler(async (req, res) => {
    const data = await usersService.updatePrivacySettings(req.user.sub, req.body);
    res.json({ success: true, data });
  })
);

router.put(
  '/users/notifications-settings',
  validate(
    Joi.object({
      matches: Joi.boolean(),
      messages: Joi.boolean(),
      gifts: Joi.boolean(),
      promotions: Joi.boolean(),
      system: Joi.boolean(),
    }).min(1)
  ),
  asyncHandler(async (req, res) => {
    const data = await usersService.updateNotificationSettings(req.user.sub, req.body);
    res.json({ success: true, data });
  })
);

router.post(
  '/users/pause',
  validate(Joi.object({ paused: Joi.boolean().required() })),
  asyncHandler(async (req, res) => {
    const user = await usersService.setProfilePaused(req.user.sub, req.body.paused);
    res.json({ success: true, data: user });
  })
);

router.delete(
  '/users/me',
  asyncHandler(async (req, res) => {
    const data = await usersService.deleteUserAccount(req.user.sub);
    res.json({ success: true, data });
  })
);

// Profiles & Discovery
router.get(
  '/profile/me',
  asyncHandler(async (req, res) => {
    const data = await profilesService.getOwnProfile(req.user.sub);
    res.json({ success: true, data });
  })
);

router.put(
  '/profile/me',
  validate(
    Joi.object({
      displayName: Joi.string().min(2).max(60).required(),
      gender: Joi.string().valid(...Object.values(GENDER)).required(),
      preferredGender: Joi.string().valid(...Object.values(PREFERRED_GENDER)).default('all'),
      age: Joi.number().integer().min(MIN_ADULT_AGE).max(MAX_ALLOWED_AGE).required(),
      preferredAgeMin: Joi.number().integer().min(MIN_ADULT_AGE).max(MAX_ALLOWED_AGE).default(18),
      preferredAgeMax: Joi.number().integer().min(MIN_ADULT_AGE).max(MAX_ALLOWED_AGE).default(45),
      city: Joi.string().min(2).max(80).required(),
      country: Joi.string().max(80).allow('').default(''),
      bio: Joi.string().max(500).allow('').default(''),
      interests: Joi.array().items(Joi.string().trim().max(40)).max(15).default([]),
      photos: Joi.array()
        .items(
          Joi.object({
            fileId: Joi.string().required(),
            url: Joi.string().allow(null, '').optional(),
            isPrimary: Joi.boolean().optional(),
          })
        )
        .max(6)
        .optional(),
      isVisible: Joi.boolean().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const profile = await profilesService.upsertProfile(req.user.sub, req.body);
    res.json({ success: true, data: profile });
  })
);

router.post(
  '/profile/boost',
  asyncHandler(async (req, res) => {
    const data = await profilesService.boostProfile(
      req.user.sub,
      req.headers['idempotency-key'] || null
    );
    res.json({ success: true, data });
  })
);

router.get(
  '/profiles/discover',
  asyncHandler(async (req, res) => {
    const data = await profilesService.discoverProfiles(req.user.sub, req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/profiles/:targetUserId',
  asyncHandler(async (req, res) => {
    const data = await profilesService.getPublicProfile(req.user.sub, req.params.targetUserId);
    res.json({ success: true, data });
  })
);

// Smart Matching
router.get(
  '/matching/smart',
  asyncHandler(async (req, res) => {
    const data = await matchingService.getSmartMatches(req.user.sub, {
      limit: req.query.limit || 10,
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/matching/interact',
  validate(
    Joi.object({
      targetId: Joi.string().required(),
      action: Joi.string().valid('view', 'like', 'pass', 'special_request').required(),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await matchingService.interactWithProfile({
      actorId: req.user.sub,
      targetId: req.body.targetId,
      action: req.body.action,
      idempotencyKey: req.headers['idempotency-key'] || null,
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/matching/:matchId/respond',
  validate(Joi.object({ accept: Joi.boolean().required() })),
  asyncHandler(async (req, res) => {
    const data = await matchingService.respondToMatch({
      matchId: req.params.matchId,
      userId: req.user.sub,
      accept: req.body.accept,
    });
    res.json({ success: true, data });
  })
);

router.get(
  '/matching',
  asyncHandler(async (req, res) => {
    const data = await matchingService.listUserMatches(req.user.sub, req.query);
    res.json({ success: true, data });
  })
);

// Random Chat
router.post(
  '/random-chat/start',
  asyncHandler(async (req, res) => {
    const data = await randomChatService.findAndConnectPartner(req.user.sub);
    res.json({ success: true, data });
  })
);

router.post(
  '/random-chat/leave',
  asyncHandler(async (req, res) => {
    const data = await randomChatService.leaveQueue(req.user.sub);
    res.json({ success: true, data });
  })
);

router.post(
  '/random-chat/:sessionId/end',
  asyncHandler(async (req, res) => {
    const data = await randomChatService.endSession({
      sessionId: req.params.sessionId,
      userId: req.user.sub,
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/random-chat/:sessionId/connect',
  asyncHandler(async (req, res) => {
    const data = await randomChatService.requestConnection({
      sessionId: req.params.sessionId,
      userId: req.user.sub,
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/random-chat/:sessionId/connect/respond',
  validate(Joi.object({ accept: Joi.boolean().required() })),
  asyncHandler(async (req, res) => {
    const data = await randomChatService.respondConnectionRequest({
      sessionId: req.params.sessionId,
      userId: req.user.sub,
      accept: req.body.accept,
    });
    res.json({ success: true, data });
  })
);

// Private Messaging
router.get(
  '/conversations',
  asyncHandler(async (req, res) => {
    const data = await messagingService.listConversations(req.user.sub, req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/conversations/:conversationId/messages',
  asyncHandler(async (req, res) => {
    const data = await messagingService.getMessages(
      req.user.sub,
      req.params.conversationId,
      req.query
    );
    res.json({ success: true, data });
  })
);

router.post(
  '/conversations/:conversationId/messages',
  validate(
    Joi.object({
      type: Joi.string().valid(...Object.values(MESSAGE_TYPE)).default(MESSAGE_TYPE.TEXT),
      text: Joi.string().max(2000).allow('').default(''),
      mediaFileId: Joi.string().allow(null, '').optional(),
      mediaUrl: Joi.string().allow(null, '').optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await messagingService.sendMessage({
      senderId: req.user.sub,
      conversationId: req.params.conversationId,
      ...req.body,
    });
    res.status(201).json({ success: true, data });
  })
);

router.post(
  '/conversations/:conversationId/read',
  asyncHandler(async (req, res) => {
    const data = await messagingService.markConversationRead(
      req.user.sub,
      req.params.conversationId
    );
    res.json({ success: true, data });
  })
);

router.delete(
  '/conversations/:conversationId',
  asyncHandler(async (req, res) => {
    const data = await messagingService.deleteConversationForUser(
      req.user.sub,
      req.params.conversationId
    );
    res.json({ success: true, data });
  })
);

// Wallet, Coins & Payments
router.get(
  '/wallet',
  asyncHandler(async (req, res) => {
    const wallet = await walletService.getWalletSummary(req.user.sub);
    res.json({ success: true, data: wallet });
  })
);

router.get(
  '/wallet/transactions',
  asyncHandler(async (req, res) => {
    const data = await walletService.getLedgerHistory(req.user.sub, req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/coins/packages',
  asyncHandler(async (_req, res) => {
    const data = await coinsService.listCoinPackages({ activeOnly: true });
    res.json({ success: true, data });
  })
);

router.get(
  '/coins/pricing',
  asyncHandler(async (_req, res) => {
    const data = await coinsService.listCoinPricing();
    res.json({ success: true, data });
  })
);

router.post(
  '/coins/purchase-with-fiat',
  validate(Joi.object({ packageId: Joi.string().required() })),
  asyncHandler(async (req, res) => {
    const data = await coinsService.purchasePackageWithFiat({
      userId: req.user.sub,
      packageId: req.body.packageId,
      idempotencyKey: req.headers['idempotency-key'] || null,
    });
    res.json({ success: true, data });
  })
);

router.get(
  '/payments/instructions',
  asyncHandler(async (_req, res) => {
    const data = await paymentsService.getBankTransferInstructions();
    res.json({ success: true, data });
  })
);

router.post(
  '/payments/manual',
  validate(
    Joi.object({
      packageId: Joi.string().allow(null, '').optional(),
      amountFiat: Joi.number().positive().optional(),
      currency: Joi.string().uppercase().default('USD'),
      referenceNumber: Joi.string().min(4).required(),
      proofFileId: Joi.string().allow(null, '').optional(),
      proofUrl: Joi.string().allow(null, '').optional(),
      bankName: Joi.string().allow('').default(''),
      senderAccountName: Joi.string().allow('').default(''),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await paymentsService.createManualPaymentRequest({
      userId: req.user.sub,
      ...req.body,
      idempotencyKey: req.headers['idempotency-key'] || null,
    });
    res.status(201).json({ success: true, data });
  })
);

router.get(
  '/payments/my',
  asyncHandler(async (req, res) => {
    const data = await paymentsService.listPayments({ ...req.query, userId: req.user.sub });
    res.json({ success: true, data });
  })
);

// VIP Subscriptions
router.get(
  '/subscriptions/plans',
  asyncHandler(async (_req, res) => {
    const data = await subscriptionsService.listPlans({ activeOnly: true });
    res.json({ success: true, data });
  })
);

router.post(
  '/subscriptions/subscribe',
  validate(
    Joi.object({
      planId: Joi.string().required(),
      paymentMethod: Joi.string().valid('coins', 'fiat').default('coins'),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await subscriptionsService.subscribe({
      userId: req.user.sub,
      planId: req.body.planId,
      paymentMethod: req.body.paymentMethod,
      idempotencyKey: req.headers['idempotency-key'] || null,
    });
    res.status(201).json({ success: true, data });
  })
);

router.get(
  '/subscriptions/my',
  asyncHandler(async (req, res) => {
    const data = await subscriptionsService.getUserSubscriptions(req.user.sub);
    res.json({ success: true, data });
  })
);

// Virtual Gifts
router.get(
  '/gifts',
  asyncHandler(async (_req, res) => {
    const data = await giftsService.listGifts({ activeOnly: true });
    res.json({ success: true, data });
  })
);

router.post(
  '/gifts/send',
  validate(
    Joi.object({
      recipientId: Joi.string().required(),
      giftId: Joi.string().required(),
      message: Joi.string().max(300).allow('').default(''),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await giftsService.sendGift({
      senderId: req.user.sub,
      ...req.body,
      idempotencyKey: req.headers['idempotency-key'] || null,
    });
    res.status(201).json({ success: true, data });
  })
);

router.get(
  '/gifts/history',
  asyncHandler(async (req, res) => {
    const data = await giftsService.listUserGiftHistory(req.user.sub, req.query);
    res.json({ success: true, data });
  })
);

// Referrals & Rewards
router.get(
  '/referrals/me',
  asyncHandler(async (req, res) => {
    const data = await referralsService.getUserReferralStats(req.user.sub);
    res.json({ success: true, data });
  })
);

router.post(
  '/referrals/apply',
  validate(Joi.object({ referralCode: Joi.string().required() })),
  asyncHandler(async (req, res) => {
    const data = await referralsService.applyReferralCode({
      referredUserId: req.user.sub,
      referralCode: req.body.referralCode,
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/rewards/daily',
  asyncHandler(async (req, res) => {
    const data = await referralsService.claimDailyReward(req.user.sub);
    res.json({ success: true, data });
  })
);

// Notifications & Moderation
router.get(
  '/notifications',
  asyncHandler(async (req, res) => {
    const data = await notificationsService.listUserNotifications(req.user.sub, req.query);
    res.json({ success: true, data });
  })
);

router.post(
  '/notifications/read',
  validate(Joi.object({ notificationId: Joi.string().allow(null, '').optional() })),
  asyncHandler(async (req, res) => {
    const modifiedCount = await notificationsService.markAsRead(
      req.user.sub,
      req.body.notificationId || null
    );
    res.json({ success: true, data: { modifiedCount } });
  })
);

router.post(
  '/moderation/block',
  validate(Joi.object({ blockedId: Joi.string().required(), reason: Joi.string().allow('').default('') })),
  asyncHandler(async (req, res) => {
    const data = await moderationService.blockUser({
      blockerId: req.user.sub,
      blockedId: req.body.blockedId,
      reason: req.body.reason,
    });
    res.json({ success: true, data });
  })
);

router.delete(
  '/moderation/block/:blockedId',
  asyncHandler(async (req, res) => {
    const removed = await moderationService.unblockUser({
      blockerId: req.user.sub,
      blockedId: req.params.blockedId,
    });
    res.json({ success: true, data: { removed } });
  })
);

router.post(
  '/moderation/report',
  validate(
    Joi.object({
      reportedUserId: Joi.string().required(),
      reason: Joi.string().valid(...Object.values(REPORT_REASON)).required(),
      description: Joi.string().max(1000).allow('').default(''),
      contextType: Joi.string().valid('profile', 'message', 'random_chat', 'other').default('profile'),
      contextId: Joi.string().allow(null, '').optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await moderationService.createReport({
      reporterId: req.user.sub,
      ...req.body,
    });
    res.status(201).json({ success: true, data });
  })
);

module.exports = router;
