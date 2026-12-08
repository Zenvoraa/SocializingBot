'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const { Telegraf } = require('telegraf');
const {
  connectTestDb,
  resetTestDb,
  disconnectTestDb,
  createMemoryRedis,
} = require('./helpers/testDb');
const { createApp } = require('../src/app');
const { env } = require('../src/config/env');
const { ADMIN_ROLES } = require('../src/config/constants');
const { adminAuthService } = require('../src/modules/admin');
const { AdminUser } = require('../src/modules/users');
const usersService = require('../src/modules/users/users.service');
const profilesService = require('../src/modules/profiles/profiles.service');
const paymentsService = require('../src/modules/payments/payments.service');
const walletService = require('../src/modules/wallet/wallet.service');
const { CoinPackage } = require('../src/modules/coins');
const { SubscriptionPlan } = require('../src/modules/subscriptions');
const { Gift } = require('../src/modules/gifts');
const { verifyTelegramWebAppInitData } = require('../src/middlewares/auth');
const { registerBotHandlers } = require('../src/bot');
const { createBotSessionMiddleware } = require('../src/bot/sessionStore');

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

test('Deactivated admin accounts cannot reuse previously issued JWT access tokens', async () => {
  const superAdmin = await AdminUser.findOne({ email: env.adminSeed.email }).lean();
  await adminAuthService.createAdminUser({
    email: 'temp-mod@example.com',
    name: 'Temp Mod',
    password: 'StrongPassword123!',
    role: ADMIN_ROLES.MODERATOR,
    createdBy: superAdmin._id,
  });

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: 'temp-mod@example.com',
    password: 'StrongPassword123!',
  });
  assert.equal(loginRes.status, 200);
  const modToken = loginRes.body.data.accessToken;

  await AdminUser.updateOne({ email: 'temp-mod@example.com' }, { $set: { isActive: false } });

  const rejectedRes = await request(app)
    .get('/api/v1/admin/moderation/reports')
    .set('Authorization', `Bearer ${modToken}`);
  assert.equal(rejectedRes.status, 403);
});

test('NoSQL injection payloads and invalid PATCH fields are blocked by sanitization and Joi', async () => {
  const nosqlAttempt = await request(app).post('/api/v1/auth/login').send({
    email: { $gt: '' },
    password: 'StrongPassword123!',
  });
  assert.equal(nosqlAttempt.status, 400);

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
  });
  const token = loginRes.body.data.accessToken;

  const plan = await SubscriptionPlan.findOne({ slug: 'vip-monthly' }).lean();
  const badPlanPatch = await request(app)
    .patch(`/api/v1/admin/subscriptions/plans/${plan._id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ priceCoins: -50 });
  assert.equal(badPlanPatch.status, 400);

  const gift = await Gift.findOne({ slug: 'rose' }).lean();
  const badGiftPatch = await request(app)
    .patch(`/api/v1/admin/gifts/${gift._id}`)
    .set('Authorization', `Bearer ${token}`)
    .send({ coinPrice: 0 });
  assert.equal(badGiftPatch.status, 400);
});

test('Telegram WebApp initData HMAC-SHA256 verification rejects tampering and accepts valid signatures', () => {
  const botToken = '123456:TEST_BOT_SECRET_TOKEN';
  const userObj = JSON.stringify({ id: 778899, first_name: 'Sam' });
  const authDate = '1700000000';
  const entries = [
    ['auth_date', authDate],
    ['user', userObj],
  ];
  const dataCheck = entries.map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secretKey).update(dataCheck).digest('hex');

  const initData = new URLSearchParams([...entries, ['hash', hash]]).toString();
  const verified = verifyTelegramWebAppInitData(initData, botToken);
  assert.equal(verified.id, 778899);

  const tampered = initData.replace('778899', '111111');
  assert.equal(verifyTelegramWebAppInitData(tampered, botToken), null);
});

test('Concurrent payment approval requests credit the user wallet exactly once', async () => {
  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
  });
  const token = loginRes.body.data.accessToken;

  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'conc-pay-1' });
  const pkg = await CoinPackage.findOne({ slug: 'basic' }).lean();
  const { payment } = await paymentsService.createManualPaymentRequest({
    userId: user._id,
    packageId: pkg._id,
    referenceNumber: 'CONC-REF-001',
    proofFileId: 'proof-conc-001',
  });

  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      request(app)
        .post(`/api/v1/admin/payments/${payment._id}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({ adminNotes: 'Parallel click test' })
    )
  );

  const okCount = responses.filter((r) => r.status === 200).length;
  const conflictCount = responses.filter((r) => r.status === 409).length;
  assert.equal(okCount, 1);
  assert.equal(conflictCount, 4);

  const wallet = await walletService.getWalletSummary(user._id);
  assert.equal(wallet.coinBalance, pkg.coins + (pkg.bonusCoins || 0));
});

test('VIP city discovery escapes regex metacharacters safely and Telegram bot deduplicates replayed update_ids', async () => {
  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'regex-u1' });
  await usersService.acceptTermsAndConfirmAdult({
    userId: user._id,
    termsAccepted: true,
    isAdultConfirmed: true,
    age: 26,
  });
  await usersService.completeAgeVerification({ userId: user._id, verified: true });
  await profilesService.upsertProfile(user._id, {
    displayName: 'RegexSafe',
    gender: 'female',
    preferredGender: 'male',
    age: 26,
    city: 'Vienna',
    bio: 'Testing regex safety in city filtering.',
    interests: ['music'],
    photos: [{ fileId: 'p1', isPrimary: true }],
  });
  await require('../src/modules/users').User.updateOne(
    { _id: user._id },
    { $set: { isVip: true } }
  );

  const discovery = await profilesService.discoverProfiles(user._id, {
    city: 'Vienna(.*)+$',
  });
  assert.deepEqual(discovery.items, []);

  // Duplicate Telegram update_id guard
  const redis = createMemoryRedis();
  const bot = new Telegraf('123456:DEDUP_TEST');
  bot.botInfo = { id: 1, is_bot: true, first_name: 'Test', username: 'test_bot' };
  let replyCount = 0;
  bot.use((ctx, next) => {
    ctx.telegram.callApi = async (method) => {
      if (method === 'sendMessage') replyCount += 1;
      return { message_id: 1, chat: { id: 1 } };
    };
    return next();
  });
  registerBotHandlers(bot, { sessionMiddleware: createBotSessionMiddleware(redis), redis });

  const dupUpdate = {
    update_id: 9001,
    message: {
      message_id: 1,
      date: Math.floor(Date.now() / 1000),
      chat: { id: 880011, type: 'private' },
      from: { id: 880011, is_bot: false, first_name: 'DupUser' },
      text: '/help',
      entities: [{ offset: 0, length: 5, type: 'bot_command' }],
    },
  };

  await bot.handleUpdate(dupUpdate);
  await bot.handleUpdate(dupUpdate);
  assert.equal(replyCount, 1);
});
