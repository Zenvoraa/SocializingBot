'use strict';

const express = require('express');
const Joi = require('joi');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middlewares/validate');
const { authenticateAdmin, verifyTelegramWebAppInitData } = require('../middlewares/auth');
const { env } = require('../config/env');
const { createRateLimiter } = require('../middlewares/rateLimiter');
const { adminAuthService } = require('../modules/admin');
const { AuthenticationError } = require('../utils/AppError');

const router = express.Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  prefix: 'rl:auth:',
});

const loginSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(6).required(),
  twoFactorCode: Joi.string().length(6).pattern(/^\d+$/).optional(),
});

const refreshSchema = Joi.object({
  refreshToken: Joi.string().required(),
});

const twoFactorCodeSchema = Joi.object({
  code: Joi.string().length(6).pattern(/^\d+$/).required(),
});

router.post(
  '/login',
  authRateLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await adminAuthService.login({
      ...req.body,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    res.json({ success: true, data: result });
  })
);

router.post(
  '/telegram-login',
  validate(Joi.object({ initData: Joi.string().required(), telegramId: Joi.string().pattern(/^\d{5,20}$/).required() })),
  asyncHandler(async (req, res) => {
    const telegramUser = verifyTelegramWebAppInitData(req.body.initData, env.telegram.botToken);
    if (!telegramUser || String(telegramUser.id) !== String(req.body.telegramId)) {
      throw new AuthenticationError('Invalid Telegram authentication');
    }
    const result = await adminAuthService.loginWithTelegramId({ telegramId: req.body.telegramId });
    res.json({ success: true, data: result });
  })
);

router.post(
  '/refresh',
  authRateLimiter,
  validate(refreshSchema),
  asyncHandler(async (req, res) => {
    const tokens = await adminAuthService.refreshAccessToken(req.body.refreshToken);
    res.json({ success: true, data: tokens });
  })
);

router.get(
  '/me',
  authenticateAdmin,
  asyncHandler(async (req, res) => {
    const admin = await adminAuthService.getAdminProfile(req.admin.sub);
    res.json({ success: true, data: admin });
  })
);

router.post(
  '/2fa/setup',
  authenticateAdmin,
  asyncHandler(async (req, res) => {
    const data = await adminAuthService.setupTwoFactor(req.admin.sub);
    res.json({ success: true, data });
  })
);

router.post(
  '/2fa/enable',
  authenticateAdmin,
  validate(twoFactorCodeSchema),
  asyncHandler(async (req, res) => {
    const data = await adminAuthService.enableTwoFactor(req.admin.sub, req.body.code);
    res.json({ success: true, data });
  })
);

router.post(
  '/2fa/disable',
  authenticateAdmin,
  validate(twoFactorCodeSchema),
  asyncHandler(async (req, res) => {
    const data = await adminAuthService.disableTwoFactor(req.admin.sub, req.body.code);
    res.json({ success: true, data });
  })
);

module.exports = router;
