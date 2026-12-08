'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { connectTestDb, resetTestDb, disconnectTestDb } = require('./helpers/testDb');
const { createApp } = require('../src/app');
const { env } = require('../src/config/env');
const { ADMIN_ROLES } = require('../src/config/constants');
const { generateTotpCode } = require('../src/utils/totp');
const { adminAuthService } = require('../src/modules/admin');
const { AdminUser } = require('../src/modules/users');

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

test('Admin authentication, 2FA, and RBAC role boundaries are enforced', async () => {
  // Login as seeded Super Admin
  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
  });
  assert.equal(loginRes.status, 200);
  const superToken = loginRes.body.data.accessToken;
  assert.ok(superToken);

  // Super Admin creates a Moderator and a Finance Manager
  const superAdminDoc = await AdminUser.findOne({ email: env.adminSeed.email }).lean();
  await adminAuthService.createAdminUser({
    email: 'mod@example.com',
    name: 'Mod One',
    password: 'StrongPassword123!',
    role: ADMIN_ROLES.MODERATOR,
    createdBy: superAdminDoc._id,
  });
  await adminAuthService.createAdminUser({
    email: 'finance@example.com',
    name: 'Finance One',
    password: 'StrongPassword123!',
    role: ADMIN_ROLES.FINANCE_MANAGER,
    createdBy: superAdminDoc._id,
  });

  const modLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'mod@example.com',
    password: 'StrongPassword123!',
  });
  const modToken = modLogin.body.data.accessToken;

  const finLogin = await request(app).post('/api/v1/auth/login').send({
    email: 'finance@example.com',
    password: 'StrongPassword123!',
  });
  const finToken = finLogin.body.data.accessToken;

  // Moderator can view reports, CANNOT view payments or wallets
  const modReports = await request(app)
    .get('/api/v1/admin/moderation/reports')
    .set('Authorization', `Bearer ${modToken}`);
  assert.equal(modReports.status, 200);

  const modPayments = await request(app)
    .get('/api/v1/admin/payments')
    .set('Authorization', `Bearer ${modToken}`);
  assert.equal(modPayments.status, 403);

  // Finance Manager can view payments, CANNOT create admin users or view reports
  const finPayments = await request(app)
    .get('/api/v1/admin/payments')
    .set('Authorization', `Bearer ${finToken}`);
  assert.equal(finPayments.status, 200);

  const finCreateAdmin = await request(app)
    .post('/api/v1/admin/admins')
    .set('Authorization', `Bearer ${finToken}`)
    .send({
      email: 'hacker@example.com',
      name: 'Hacker',
      password: 'Password123!',
      role: ADMIN_ROLES.SUPER_ADMIN,
    });
  assert.equal(finCreateAdmin.status, 403);

  // Super Admin overview & analytics return real data
  const overview = await request(app)
    .get('/api/v1/admin/overview')
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(overview.status, 200);
  assert.equal(typeof overview.body.data.totalUsers, 'number');

  const analytics = await request(app)
    .get('/api/v1/admin/analytics')
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(analytics.status, 200);
  assert.ok(analytics.body.data.activeUsers);

  // Enable 2FA on Super Admin and verify login requires TOTP
  const setup2fa = await request(app)
    .post('/api/v1/auth/2fa/setup')
    .set('Authorization', `Bearer ${superToken}`);
  assert.equal(setup2fa.status, 200);
  const code = generateTotpCode(setup2fa.body.data.secret);

  const enable2fa = await request(app)
    .post('/api/v1/auth/2fa/enable')
    .set('Authorization', `Bearer ${superToken}`)
    .send({ code });
  assert.equal(enable2fa.status, 200);

  const loginWithout2fa = await request(app).post('/api/v1/auth/login').send({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
  });
  assert.equal(loginWithout2fa.status, 401);

  const loginWith2fa = await request(app).post('/api/v1/auth/login').send({
    email: env.adminSeed.email,
    password: env.adminSeed.password,
    twoFactorCode: generateTotpCode(setup2fa.body.data.secret),
  });
  assert.equal(loginWith2fa.status, 200);
});

test('Platform API enforces user isolation and rejects unauthenticated requests', async () => {
  const unauthRes = await request(app).get('/api/v1/platform/wallet');
  assert.equal(unauthRes.status, 401);

  const regA = await request(app).post('/api/v1/platform/users/register').send({
    telegramId: 'api-user-a',
  });
  assert.equal(regA.status, 201);
  const tokenA = regA.body.data.token;

  const regB = await request(app).post('/api/v1/platform/users/register').send({
    telegramId: 'api-user-b',
  });
  assert.equal(regB.status, 201);
  const tokenB = regB.body.data.token;

  // User A cannot call Admin routes with a user token
  const adminAttempt = await request(app)
    .get('/api/v1/admin/overview')
    .set('Authorization', `Bearer ${tokenA}`);
  assert.equal(adminAttempt.status, 401);

  // User B sees only their own wallet
  const walletB = await request(app)
    .get('/api/v1/platform/wallet')
    .set('Authorization', `Bearer ${tokenB}`);
  assert.equal(walletB.status, 200);
  assert.equal(walletB.body.data.userId, regB.body.data.user._id);
});
