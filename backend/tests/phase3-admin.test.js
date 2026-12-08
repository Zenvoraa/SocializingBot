'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const request = require('supertest');
const { connectTestDb, resetTestDb, disconnectTestDb } = require('./helpers/testDb');
const { createApp } = require('../src/app');
const { env } = require('../src/config/env');
const { CURRENCY_TYPE, TRANSACTION_TYPE } = require('../src/config/constants');
const usersService = require('../src/modules/users/users.service');
const walletService = require('../src/modules/wallet/wallet.service');
const subscriptionsService = require('../src/modules/subscriptions/subscriptions.service');
const { CoinPackage } = require('../src/modules/coins');
const { SubscriptionPlan } = require('../src/modules/subscriptions');

let app;

test.before(async () => {
  await connectTestDb();
  app = createApp();
});

test.beforeEach(async () => {
  await resetTestDb();
});

test.after(async () => {
  await disconnectTestDb();
});

test('Phase 3 Admin endpoints handle overview, user detail transactions, package deactivate, subscription status, referrals summary & gift image upload', async () => {
  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
  });
  const token = loginRes.body.data.accessToken;

  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'p3-user-1' });
  await walletService.creditWallet({
    userId: user._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 500,
    type: TRANSACTION_TYPE.PURCHASE,
    description: 'Test purchase',
  });

  const plan = await SubscriptionPlan.findOne({ slug: 'vip-monthly' }).lean();
  const subRes = await subscriptionsService.subscribe({
    userId: user._id,
    planId: plan._id,
    paymentMethod: 'coins',
  });

  // Overview includes activeVipSubscriptions
  const overviewRes = await request(app)
    .get('/api/v1/admin/overview')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(overviewRes.status, 200);
  assert.equal(overviewRes.body.data.activeVipSubscriptions, 1);

  // User detail includes recent transactions
  const detailRes = await request(app)
    .get(`/api/v1/admin/users/${user._id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(detailRes.status, 200);
  assert.ok(Array.isArray(detailRes.body.data.transactions));
  assert.ok(detailRes.body.data.transactions.length >= 2);

  // Deactivate coin package
  const pkg = await CoinPackage.findOne({ slug: 'basic' }).lean();
  const delPkgRes = await request(app)
    .delete(`/api/v1/admin/coins/packages/${pkg._id}`)
    .set('Authorization', `Bearer ${token}`);
  assert.equal(delPkgRes.status, 200);
  assert.equal(delPkgRes.body.data.isActive, false);

  // Cancel subscription via admin endpoint
  const subPatchRes = await request(app)
    .patch(`/api/v1/admin/subscriptions/${subRes.subscription._id}/status`)
    .set('Authorization', `Bearer ${token}`)
    .send({ status: 'cancelled' });
  assert.equal(subPatchRes.status, 200);
  assert.equal(subPatchRes.body.data.status, 'cancelled');

  // Referrals summary
  const refSummaryRes = await request(app)
    .get('/api/v1/admin/referrals/summary')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(refSummaryRes.status, 200);
  assert.ok(refSummaryRes.body.data.config);

  // Gift image upload validation (reject non-PNG signature, accept real 1x1 PNG)
  const badUpload = await request(app)
    .post('/api/v1/admin/gifts/upload')
    .set('Authorization', `Bearer ${token}`)
    .send({ dataUrl: 'data:image/png;base64,bm90YXBuZw==' });
  assert.equal(badUpload.status, 400);

  const validPngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  const goodUpload = await request(app)
    .post('/api/v1/admin/gifts/upload')
    .set('Authorization', `Bearer ${token}`)
    .send({ dataUrl: `data:image/png;base64,${validPngBase64}` });
  assert.equal(goodUpload.status, 201);
  assert.match(goodUpload.body.data.imageUrl, /^\/uploads\/gifts\/.+\.png$/);

  const uploadedPath = path.resolve(
    __dirname,
    '../uploads/gifts',
    path.basename(goodUpload.body.data.imageUrl)
  );
  await fs.unlink(uploadedPath).catch(() => {});
});
