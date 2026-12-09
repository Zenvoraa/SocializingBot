'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const Joi = require('joi');
const request = require('supertest');
const mongoose = require('mongoose');

const { loadEnv } = require('../src/config/env');
const { redactSensitive } = require('../src/config/logger');
const { createApp } = require('../src/app');
const { normalizeLanguage, t, translateBotText, localizeTelegramMarkup } = require('../src/i18n/translations');
const validate = require('../src/middlewares/validate');
const errorHandler = require('../src/middlewares/errorHandler');

const { User, AdminUser } = require('../src/modules/users');
const { Profile } = require('../src/modules/profiles');
const { Wallet } = require('../src/modules/wallet');
const { Transaction } = require('../src/modules/transactions');

test('Environment loader enforces production secrets', () => {
  assert.throws(() => {
    loadEnv({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'short',
    });
  }, /Environment validation failed/);

  const devConfig = loadEnv({ NODE_ENV: 'test', PORT: '4500' });
  assert.equal(devConfig.port, 4500);
  assert.equal(devConfig.isTest, true);
});

test('Logger redacts sensitive keys recursively', () => {
  const cleaned = redactSensitive({
    userId: '123',
    password: 'super-secret-password',
    nested: {
      authorization: 'Bearer xyz',
      botToken: '123:ABC',
      safeField: 'visible',
    },
  });

  assert.equal(cleaned.password, '[REDACTED]');
  assert.equal(cleaned.nested.authorization, '[REDACTED]');
  assert.equal(cleaned.nested.botToken, '[REDACTED]');
  assert.equal(cleaned.nested.safeField, 'visible');
});

test('Express foundation endpoints respond with expected JSON contracts', async () => {
  const app = createApp();

  const rootRes = await request(app).get('/api/v1');
  assert.equal(rootRes.status, 200);
  assert.equal(rootRes.body.success, true);

  const liveRes = await request(app).get('/api/v1/health/live');
  assert.equal(liveRes.status, 200);
  assert.equal(liveRes.body.status, 'alive');

  const notFoundRes = await request(app).get('/api/v1/does-not-exist');
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.body.success, false);
  assert.equal(notFoundRes.body.error.code, 'ROUTE_NOT_FOUND');
});

test('Joi validation middleware returns structured 400 error', async () => {
  const app = express();
  app.use(express.json());
  const schema = Joi.object({
    age: Joi.number().integer().min(18).required(),
  });
  app.post('/check', validate(schema), (req, res) => {
    res.json({ ok: true, age: req.body.age });
  });
  app.use(errorHandler);

  const badRes = await request(app).post('/check').send({ age: 16 });
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.error.code, 'VALIDATION_ERROR');

  const goodRes = await request(app).post('/check').send({ age: 25 });
  assert.equal(goodRes.status, 200);
  assert.equal(goodRes.body.age, 25);
});

test('Localization normalizes Persian and English preferences', () => {
  assert.equal(normalizeLanguage('fa-IR'), 'fa');
  assert.equal(normalizeLanguage('en-US'), 'en');
  assert.equal(t('unknown', 'profile'), '👤 My Profile');
  assert.equal(translateBotText('fa', 'Main Menu'), 'منوی اصلی');
  assert.ok(translateBotText('fa', 'Main Menu').includes('منوی اصلی'));
  assert.equal(translateBotText('fa', 'Online Status: Visible'), 'وضعیت آنلاین: نمایش داده‌شده');
  assert.equal(translateBotText('fa', 'This reward has already been claimed'), 'این پاداش قبلاً دریافت شده است');
  const markup = localizeTelegramMarkup('fa', { reply_markup: { inline_keyboard: [[{ text: 'Like', callback_data: 'x' }]] } });
  assert.equal(markup.reply_markup.inline_keyboard[0][0].text, 'پسندیدن');

  const user = new User({ telegramId: 'locale-user', languageCode: 'fa', languageSelected: true });
  assert.equal(user.languageCode, 'fa');
  assert.equal(user.languageSelected, true);

  const profile = new Profile({
    userId: new mongoose.Types.ObjectId(),
    displayName: 'No Photo',
    gender: 'female',
    age: 25,
    city: 'Tehran',
    photos: [],
  });
  profile.photos = [{ fileId: 'telegram-profile-photo', isPrimary: true }];
  assert.equal(profile.validateSync(), undefined);
  assert.equal(profile.photos.length, 1);
  assert.equal(profile.photos[0].fileId, 'telegram-profile-photo');
});

test('Multi-admin records separate permanent owner from Telegram-linked additional admins', () => {
  const owner = new AdminUser({
    email: 'owner@nexora.local', name: 'Main Owner', passwordHash: 'hash',
    telegramId: '50382626', isMainOwner: true, role: 'super_admin', isActive: true,
  });
  assert.equal(owner.validateSync(), undefined);
  assert.equal(owner.telegramId, '50382626');
  assert.equal(owner.isMainOwner, true);

  const additional = new AdminUser({
    email: 'telegram_123456789@nexora.local', name: 'Additional Admin', passwordHash: 'hash',
    telegramId: '123456789', isMainOwner: false, role: 'admin', isActive: true,
  });
  assert.equal(additional.validateSync(), undefined);
  assert.equal(additional.isMainOwner, false);
  assert.equal(additional.role, 'admin');
});

test('Core Mongoose models enforce adult age and financial invariants', () => {
  const underageProfile = new Profile({
    userId: new mongoose.Types.ObjectId(),
    displayName: 'Alex',
    gender: 'male',
    age: 17,
    city: 'Berlin',
  });
  const profileErr = underageProfile.validateSync();
  assert.ok(profileErr.errors.age, 'Profile under 18 must fail schema validation');

  const negativeWallet = new Wallet({
    userId: new mongoose.Types.ObjectId(),
    coinBalance: -5,
    fiatBalance: -1,
  });
  const walletErr = negativeWallet.validateSync();
  assert.ok(walletErr.errors.coinBalance, 'Negative coinBalance must fail validation');
  assert.ok(walletErr.errors.fiatBalance, 'Negative fiatBalance must fail validation');

  const user = new User({ telegramId: '987654321' });
  assert.equal(user.isEligibleForDating(), false);

  assert.equal(typeof Transaction.schema.obj.idempotencyKey, 'object');
});
