'use strict';

const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Joi = require('joi');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middlewares/validate');
const { authenticateAdmin, authorizeRoles } = require('../middlewares/auth');
const { ValidationError } = require('../utils/AppError');
const {
  ADMIN_ROLES,
  CURRENCY_TYPE,
  REPORT_STATUS,
  SUBSCRIPTION_STATUS,
} = require('../config/constants');
const { adminAuthService, adminService, analyticsService } = require('../modules/admin');
const usersService = require('../modules/users/users.service');
const paymentsService = require('../modules/payments/payments.service');
const walletService = require('../modules/wallet/wallet.service');
const coinsService = require('../modules/coins/coins.service');
const subscriptionsService = require('../modules/subscriptions/subscriptions.service');
const giftsService = require('../modules/gifts/gifts.service');
const referralsService = require('../modules/referrals/referrals.service');
const moderationService = require('../modules/moderation/moderation.service');
const channelMembershipService = require('../modules/bot/channelMembership.service');

const router = express.Router();

router.use(authenticateAdmin);

const ALL_ROLES = Object.values(ADMIN_ROLES);
const USER_MOD_ROLES = [
  ADMIN_ROLES.SUPER_ADMIN,
  ADMIN_ROLES.ADMIN,
  ADMIN_ROLES.MODERATOR,
  ADMIN_ROLES.SUPPORT_AGENT,
];
const FINANCE_ROLES = [
  ADMIN_ROLES.SUPER_ADMIN,
  ADMIN_ROLES.ADMIN,
  ADMIN_ROLES.FINANCE_MANAGER,
];
const CONFIG_ROLES = [ADMIN_ROLES.SUPER_ADMIN, ADMIN_ROLES.ADMIN];
const MODERATION_ROLES = [
  ADMIN_ROLES.SUPER_ADMIN,
  ADMIN_ROLES.ADMIN,
  ADMIN_ROLES.MODERATOR,
];

// Overview & Analytics
router.get(
  '/overview',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (_req, res) => {
    const data = await analyticsService.getOverviewMetrics();
    res.json({ success: true, data });
  })
);

router.get(
  '/analytics',
  authorizeRoles(
    ADMIN_ROLES.SUPER_ADMIN,
    ADMIN_ROLES.ADMIN,
    ADMIN_ROLES.FINANCE_MANAGER
  ),
  asyncHandler(async (req, res) => {
    const data = await analyticsService.getAnalyticsReport({ days: req.query.days });
    res.json({ success: true, data });
  })
);

// Users management
router.get(
  '/users',
  authorizeRoles(...USER_MOD_ROLES),
  asyncHandler(async (req, res) => {
    const data = await usersService.searchUsers(req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/users/:id',
  authorizeRoles(...USER_MOD_ROLES),
  asyncHandler(async (req, res) => {
    const data = await adminService.getUserDetail(req.params.id);
    res.json({ success: true, data });
  })
);

router.post(
  '/users/:id/verify',
  authorizeRoles(...MODERATION_ROLES),
  validate(Joi.object({ verified: Joi.boolean().required(), reason: Joi.string().allow('').default('') })),
  asyncHandler(async (req, res) => {
    const user = await usersService.completeAgeVerification({
      userId: req.params.id,
      verified: req.body.verified,
      adminId: req.admin.sub,
      reason: req.body.reason,
    });
    res.json({ success: true, data: user });
  })
);

router.post(
  '/users/:id/suspend',
  authorizeRoles(...MODERATION_ROLES),
  validate(Joi.object({ reason: Joi.string().min(3).required(), days: Joi.number().integer().min(0).default(7) })),
  asyncHandler(async (req, res) => {
    const user = await adminService.suspendUser({
      userId: req.params.id,
      adminId: req.admin.sub,
      reason: req.body.reason,
      days: req.body.days,
    });
    res.json({ success: true, data: user });
  })
);

router.post(
  '/users/:id/restore',
  authorizeRoles(...MODERATION_ROLES),
  validate(Joi.object({ reason: Joi.string().allow('').default('Restored by administrator') })),
  asyncHandler(async (req, res) => {
    const user = await adminService.restoreUser({
      userId: req.params.id,
      adminId: req.admin.sub,
      reason: req.body.reason,
    });
    res.json({ success: true, data: user });
  })
);

// Payments management
router.get(
  '/payments',
  authorizeRoles(...FINANCE_ROLES),
  asyncHandler(async (req, res) => {
    const data = await paymentsService.listPayments(req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/payments/:id',
  authorizeRoles(...FINANCE_ROLES),
  asyncHandler(async (req, res) => {
    const data = await paymentsService.getPaymentById(req.params.id);
    res.json({ success: true, data });
  })
);

router.post(
  '/payments/:id/approve',
  authorizeRoles(...FINANCE_ROLES),
  validate(Joi.object({ adminNotes: Joi.string().allow('').default('') })),
  asyncHandler(async (req, res) => {
    const data = await paymentsService.approvePayment({
      paymentId: req.params.id,
      adminId: req.admin.sub,
      adminNotes: req.body.adminNotes,
    });
    res.json({ success: true, data });
  })
);

router.post(
  '/payments/:id/reject',
  authorizeRoles(...FINANCE_ROLES),
  validate(
    Joi.object({
      rejectionReason: Joi.string().min(3).required(),
      adminNotes: Joi.string().allow('').default(''),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await paymentsService.rejectPayment({
      paymentId: req.params.id,
      adminId: req.admin.sub,
      rejectionReason: req.body.rejectionReason,
      adminNotes: req.body.adminNotes,
    });
    res.json({ success: true, data });
  })
);

// Wallet & Ledger management
router.get(
  '/wallets',
  authorizeRoles(...FINANCE_ROLES),
  asyncHandler(async (req, res) => {
    const data = await walletService.listWallets(req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/transactions',
  authorizeRoles(...FINANCE_ROLES),
  asyncHandler(async (req, res) => {
    const data = await walletService.listAllTransactions(req.query);
    res.json({ success: true, data });
  })
);

router.post(
  '/wallets/:userId/adjust',
  authorizeRoles(...FINANCE_ROLES),
  validate(
    Joi.object({
      currencyType: Joi.string().valid(...Object.values(CURRENCY_TYPE)).required(),
      delta: Joi.number().invalid(0).required(),
      reason: Joi.string().min(3).required(),
      idempotencyKey: Joi.string().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await walletService.adminAdjustWallet({
      userId: req.params.userId,
      currencyType: req.body.currencyType,
      delta: req.body.delta,
      reason: req.body.reason,
      adminId: req.admin.sub,
      idempotencyKey: req.body.idempotencyKey || req.headers['idempotency-key'] || null,
    });
    await moderationService.logAudit({
      actorType: 'admin',
      actorId: req.admin.sub,
      action: 'wallet.adjust',
      targetType: 'Wallet',
      targetId: req.params.userId,
      details: {
        currencyType: req.body.currencyType,
        delta: req.body.delta,
        reason: req.body.reason,
      },
    });
    res.json({ success: true, data });
  })
);

// Coin packages & feature pricing
router.get(
  '/coins/packages',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (_req, res) => {
    const data = await coinsService.listCoinPackages();
    res.json({ success: true, data });
  })
);

router.post(
  '/coins/packages',
  authorizeRoles(...FINANCE_ROLES),
  validate(
    Joi.object({
      name: Joi.string().required(),
      slug: Joi.string().lowercase().required(),
      coins: Joi.number().integer().min(1).required(),
      bonusCoins: Joi.number().integer().min(0).default(0),
      priceFiat: Joi.number().positive().required(),
      currency: Joi.string().uppercase().default('USD'),
      description: Joi.string().allow('').default(''),
      isActive: Joi.boolean().default(true),
      sortOrder: Joi.number().integer().default(0),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await coinsService.createCoinPackage(req.body);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/coins/packages/:id',
  authorizeRoles(...FINANCE_ROLES),
  validate(
    Joi.object({
      name: Joi.string(),
      coins: Joi.number().integer().min(1),
      bonusCoins: Joi.number().integer().min(0),
      priceFiat: Joi.number().positive(),
      description: Joi.string().allow(''),
      isActive: Joi.boolean(),
      sortOrder: Joi.number().integer(),
    }).min(1)
  ),
  asyncHandler(async (req, res) => {
    const data = await coinsService.updateCoinPackage(req.params.id, req.body);
    res.json({ success: true, data });
  })
);

router.delete(
  '/coins/packages/:id',
  authorizeRoles(...FINANCE_ROLES),
  asyncHandler(async (req, res) => {
    const data = await coinsService.deleteCoinPackage(req.params.id);
    res.json({ success: true, data });
  })
);

router.get(
  '/coins/pricing',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (_req, res) => {
    const data = await coinsService.listCoinPricing();
    res.json({ success: true, data });
  })
);

router.put(
  '/coins/pricing',
  authorizeRoles(...FINANCE_ROLES),
  validate(
    Joi.object({
      actionKey: Joi.string().required(),
      label: Joi.string().required(),
      coinCost: Joi.number().integer().min(0).required(),
      isActive: Joi.boolean().default(true),
      description: Joi.string().allow('').default(''),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await coinsService.upsertCoinPricing({
      ...req.body,
      adminId: req.admin.sub,
    });
    res.json({ success: true, data });
  })
);

// Subscriptions management
router.get(
  '/subscriptions/plans',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (_req, res) => {
    const data = await subscriptionsService.listPlans();
    res.json({ success: true, data });
  })
);

router.post(
  '/subscriptions/plans',
  authorizeRoles(...CONFIG_ROLES),
  validate(
    Joi.object({
      name: Joi.string().required(),
      slug: Joi.string().lowercase().required(),
      durationDays: Joi.number().integer().min(1).required(),
      priceCoins: Joi.number().integer().min(0).required(),
      priceFiat: Joi.number().min(0).default(0),
      benefits: Joi.object({
        extraDiscoveryLimit: Joi.number().integer().min(0),
        advancedFilters: Joi.boolean(),
        dailyMatchLimit: Joi.number().integer().min(0),
        vipBadge: Joi.boolean(),
        priorityVisibility: Joi.boolean(),
      }).default({}),
      description: Joi.string().allow('').default(''),
      isActive: Joi.boolean().default(true),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await subscriptionsService.createPlan(req.body);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/subscriptions/plans/:id',
  authorizeRoles(...CONFIG_ROLES),
  validate(
    Joi.object({
      name: Joi.string().min(2).max(100),
      durationDays: Joi.number().integer().min(1),
      priceCoins: Joi.number().integer().min(0),
      priceFiat: Joi.number().min(0),
      benefits: Joi.object({
        extraDiscoveryLimit: Joi.number().integer().min(0),
        advancedFilters: Joi.boolean(),
        dailyMatchLimit: Joi.number().integer().min(0),
        vipBadge: Joi.boolean(),
        priorityVisibility: Joi.boolean(),
      }),
      description: Joi.string().allow(''),
      isActive: Joi.boolean(),
    }).min(1)
  ),
  asyncHandler(async (req, res) => {
    const data = await subscriptionsService.updatePlan(req.params.id, req.body);
    res.json({ success: true, data });
  })
);

router.get(
  '/subscriptions',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (req, res) => {
    const data = await subscriptionsService.listAllSubscriptions(req.query);
    res.json({ success: true, data });
  })
);

router.patch(
  '/subscriptions/:id/status',
  authorizeRoles(...CONFIG_ROLES),
  validate(Joi.object({ status: Joi.string().valid(...Object.values(SUBSCRIPTION_STATUS)).required() })),
  asyncHandler(async (req, res) => {
    const data = await subscriptionsService.updateSubscriptionStatus({
      subscriptionId: req.params.id,
      status: req.body.status,
      adminId: req.admin.sub,
    });
    res.json({ success: true, data });
  })
);

// Gifts management
router.get(
  '/gifts',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (_req, res) => {
    const data = await giftsService.listGifts();
    res.json({ success: true, data });
  })
);

router.post(
  '/gifts/upload',
  authorizeRoles(...CONFIG_ROLES),
  express.json({ limit: '3mb' }),
  validate(
    Joi.object({
      dataUrl: Joi.string().required(),
    })
  ),
  asyncHandler(async (req, res) => {
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
      req.body.dataUrl.trim()
    );
    if (!match) {
      throw new ValidationError('Only PNG, JPEG, or WEBP base64 image uploads are supported');
    }
    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
      throw new ValidationError('Image must be between 1 byte and 2 MB');
    }
    const isPng = buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isWebp =
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    if ((mime === 'image/png' && !isPng) || (mime === 'image/jpeg' && !isJpeg) || (mime === 'image/webp' && !isWebp)) {
      throw new ValidationError('Uploaded file signature does not match declared image MIME type');
    }

    const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
    const filename = `${crypto.randomUUID()}.${ext}`;
    const targetDir = path.resolve(__dirname, '../../uploads/gifts');
    await fs.mkdir(targetDir, { recursive: true });
    await fs.writeFile(path.join(targetDir, filename), buffer);

    res.status(201).json({
      success: true,
      data: { imageUrl: `/uploads/gifts/${filename}` },
    });
  })
);

router.post(
  '/gifts',
  authorizeRoles(...CONFIG_ROLES),
  validate(
    Joi.object({
      name: Joi.string().required(),
      slug: Joi.string().lowercase().required(),
      imageUrl: Joi.string().required(),
      emoji: Joi.string().allow('').default(''),
      coinPrice: Joi.number().integer().min(1).required(),
      description: Joi.string().allow('').default(''),
      isActive: Joi.boolean().default(true),
      sortOrder: Joi.number().integer().default(0),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await giftsService.createGift(req.body);
    res.status(201).json({ success: true, data });
  })
);

router.patch(
  '/gifts/:id',
  authorizeRoles(...CONFIG_ROLES),
  validate(
    Joi.object({
      name: Joi.string().min(1).max(100),
      imageUrl: Joi.string().min(1),
      emoji: Joi.string().allow(''),
      coinPrice: Joi.number().integer().min(1),
      description: Joi.string().allow(''),
      isActive: Joi.boolean(),
      sortOrder: Joi.number().integer(),
    }).min(1)
  ),
  asyncHandler(async (req, res) => {
    const data = await giftsService.updateGift(req.params.id, req.body);
    res.json({ success: true, data });
  })
);

// Referrals
router.get(
  '/referrals',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (req, res) => {
    const data = await referralsService.listAllReferrals(req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/referrals/summary',
  authorizeRoles(...ALL_ROLES),
  asyncHandler(async (_req, res) => {
    const data = await referralsService.getReferralAnalyticsSummary();
    res.json({ success: true, data });
  })
);

// Moderation: reports, blocks, audit logs
router.get(
  '/moderation/reports',
  authorizeRoles(...MODERATION_ROLES),
  asyncHandler(async (req, res) => {
    const data = await moderationService.listReports(req.query);
    res.json({ success: true, data });
  })
);

router.post(
  '/moderation/reports/:id/review',
  authorizeRoles(...MODERATION_ROLES),
  validate(
    Joi.object({
      status: Joi.string().valid(...Object.values(REPORT_STATUS)).required(),
      actionTaken: Joi.string().valid('none', 'warning', 'suspended', 'banned').default('none'),
      resolutionNotes: Joi.string().allow('').default(''),
      suspendDays: Joi.number().integer().min(1).default(7),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await moderationService.reviewReport({
      reportId: req.params.id,
      adminId: req.admin.sub,
      ...req.body,
    });
    res.json({ success: true, data });
  })
);

router.get(
  '/moderation/blocks',
  authorizeRoles(...MODERATION_ROLES),
  asyncHandler(async (req, res) => {
    const data = await moderationService.listBlocks(req.query);
    res.json({ success: true, data });
  })
);

router.get(
  '/moderation/audit-logs',
  authorizeRoles(ADMIN_ROLES.SUPER_ADMIN, ADMIN_ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const data = await moderationService.listAuditLogs(req.query);
    res.json({ success: true, data });
  })
);

// Required Telegram channel membership
router.post(
  '/settings/required-channels/verify',
  authorizeRoles(...CONFIG_ROLES),
  validate(Joi.object({
    chatId: Joi.string().trim().min(3).max(128).required(),
    joinUrl: Joi.string().trim().allow('').default(''),
  })),
  asyncHandler(async (req, res) => {
    const data = await channelMembershipService.verifyChannel(req.body);
    res.json({ success: true, data });
  })
);

router.put(
  '/settings/required-channels',
  authorizeRoles(...CONFIG_ROLES),
  validate(Joi.object({
    enabled: Joi.boolean().required(),
    channels: Joi.array().max(3).items(Joi.object({
      chatId: Joi.string().trim().min(3).max(128).required(),
      joinUrl: Joi.string().trim().allow('').default(''),
    })).required(),
  }).custom((value, helpers) => {
    if (value.enabled && value.channels.length === 0) {
      return helpers.error('any.custom', { message: 'Add at least one channel before enabling mandatory membership.' });
    }
    const ids = value.channels.map((channel) => channel.chatId.toLowerCase());
    if (new Set(ids).size !== ids.length) {
      return helpers.error('any.custom', { message: 'Duplicate channel IDs are not allowed.' });
    }
    return value;
  })),
  asyncHandler(async (req, res) => {
    const channels = req.body.enabled
      ? await Promise.all(req.body.channels.map((channel) => channelMembershipService.verifyChannel(channel)))
      : req.body.channels.map((channel) => ({ chatId: String(channel.chatId).trim(), joinUrl: String(channel.joinUrl || '').trim(), title: channel.title || channel.chatId, username: channel.username || null }));
    const data = await adminService.updateSetting({
      key: 'required_channel_membership',
      category: 'bot',
      description: 'Channels users must join before using bot features',
      value: { enabled: req.body.enabled, channels },
      adminId: req.admin.sub,
    });
    res.json({ success: true, data: data.value });
  })
);

// Settings & Admin team management
router.get(
  '/settings',
  authorizeRoles(...CONFIG_ROLES),
  asyncHandler(async (req, res) => {
    const data = await adminService.listSettings(req.query.category || null);
    res.json({ success: true, data });
  })
);

router.put(
  '/settings',
  authorizeRoles(...CONFIG_ROLES),
  validate(
    Joi.object({
      key: Joi.string().required(),
      value: Joi.any().required(),
      category: Joi.string()
        .valid('bot', 'payment', 'coins', 'referrals', 'notifications', 'platform')
        .default('platform'),
      description: Joi.string().allow('').default(''),
    })
  ),
  asyncHandler(async (req, res) => {
    const data = await adminService.updateSetting({
      ...req.body,
      adminId: req.admin.sub,
    });
    res.json({ success: true, data });
  })
);

router.get(
  '/admins',
  authorizeRoles(ADMIN_ROLES.SUPER_ADMIN),
  asyncHandler(async (_req, res) => {
    const data = await adminAuthService.listAdminUsers();
    res.json({ success: true, data });
  })
);

router.post(
  '/admins',
  authorizeRoles(ADMIN_ROLES.SUPER_ADMIN),
  validate(Joi.object({ telegramId: Joi.string().pattern(/^\d{5,20}$/).required() })),
  asyncHandler(async (req, res) => {
    const data = await adminAuthService.addTelegramAdmin({
      telegramId: req.body.telegramId,
      createdBy: req.admin.sub,
    });
    res.status(201).json({ success: true, data });
  })
);

router.delete(
  '/admins/:id',
  authorizeRoles(ADMIN_ROLES.SUPER_ADMIN),
  asyncHandler(async (req, res) => {
    const data = await adminAuthService.removeTelegramAdmin({
      adminId: req.params.id,
      createdBy: req.admin.sub,
    });
    res.json({ success: true, data });
  })
);

module.exports = router;
