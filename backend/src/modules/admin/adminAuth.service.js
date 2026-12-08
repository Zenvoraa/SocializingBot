'use strict';

const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { env } = require('../../config/env');
const {
  AuthenticationError,
  AuthorizationError,
  ValidationError,
  NotFoundError,
  ConflictError,
} = require('../../utils/AppError');
const { generateBase32Secret, verifyTotpCode } = require('../../utils/totp');
const { ADMIN_ROLES } = require('../../config/constants');
const { AdminUser } = require('../users');
const moderationService = require('../moderation/moderation.service');

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;

function signTokens(admin) {
  const payload = {
    sub: String(admin._id),
    email: admin.email,
    name: admin.name,
    role: admin.role,
    telegramId: admin.telegramId || null,
    isMainOwner: Boolean(admin.isMainOwner),
    sessionVersion: admin.sessionVersion || 0,
  };

  const accessToken = jwt.sign(payload, env.security.jwtAccessSecret, {
    expiresIn: env.security.jwtAccessExpiresIn,
  });

  const refreshToken = jwt.sign(
    { sub: String(admin._id), type: 'refresh' },
    env.security.jwtRefreshSecret,
    { expiresIn: env.security.jwtRefreshExpiresIn }
  );

  return { accessToken, refreshToken };
}

async function login({ email, password, twoFactorCode = null, ipAddress = null, userAgent = null }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const telegramId = String(email || '').trim();
  const admin = await AdminUser.findOne({
    $or: [{ email: cleanEmail }, ...( /^\d{5,20}$/.test(telegramId) ? [{ telegramId }] : []) ],
  }).select('+passwordHash +twoFactorSecret');

  if (!admin) {
    throw new AuthenticationError('Invalid email or password');
  }
  if (!admin.isActive) {
    throw new AuthorizationError('Admin account is disabled');
  }
  if (admin.lockedUntil && admin.lockedUntil > new Date()) {
    throw new AuthorizationError('Account temporarily locked due to repeated failed logins');
  }

  const passwordValid = await bcrypt.compare(String(password || ''), admin.passwordHash);
  if (!passwordValid) {
    admin.failedLoginAttempts += 1;
    if (admin.failedLoginAttempts >= MAX_FAILED_ATTEMPTS) {
      admin.lockedUntil = new Date(Date.now() + LOCK_DURATION_MS);
    }
    await admin.save();
    throw new AuthenticationError('Invalid email or password');
  }

  if (admin.twoFactorEnabled) {
    if (!twoFactorCode) {
      throw new AuthenticationError('Two-factor authentication code required', 'TWO_FACTOR_REQUIRED');
    }
    if (!verifyTotpCode(admin.twoFactorSecret, twoFactorCode)) {
      throw new AuthenticationError('Invalid two-factor authentication code', 'INVALID_TWO_FACTOR');
    }
  }

  admin.failedLoginAttempts = 0;
  admin.lockedUntil = null;
  admin.lastLoginAt = new Date();
  await admin.save();

  const tokens = signTokens(admin);

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: admin._id,
    action: 'admin.login',
    targetType: 'AdminUser',
    targetId: String(admin._id),
    ipAddress,
    userAgent,
  });

  return {
    admin: {
      id: String(admin._id),
      email: admin.email,
      name: admin.name,
      role: admin.role,
      twoFactorEnabled: admin.twoFactorEnabled,
    },
    ...tokens,
  };
}

async function refreshAccessToken(refreshToken) {
  if (!refreshToken) {
    throw new AuthenticationError('Refresh token is required');
  }

  const decoded = jwt.verify(refreshToken, env.security.jwtRefreshSecret);
  if (decoded.type !== 'refresh') {
    throw new AuthenticationError('Invalid refresh token type');
  }

  const admin = await AdminUser.findById(decoded.sub);
  if (!admin || !admin.isActive) {
    throw new AuthenticationError('Admin session is no longer active');
  }
  if ((decoded.sessionVersion || 0) !== (admin.sessionVersion || 0)) {
    throw new AuthenticationError('Admin session has been revoked');
  }

  return signTokens(admin);
}

async function getAdminProfile(adminId) {
  const admin = await AdminUser.findById(adminId).lean();
  if (!admin) throw new NotFoundError('Admin user not found');
  return admin;
}

async function setupTwoFactor(adminId) {
  const admin = await AdminUser.findById(adminId).select('+twoFactorSecret');
  if (!admin) throw new NotFoundError('Admin user not found');

  const secret = generateBase32Secret();
  admin.twoFactorSecret = secret;
  await admin.save();

  const otpAuthUrl = `otpauth://totp/${encodeURIComponent(env.appName)}:${encodeURIComponent(
    admin.email
  )}?secret=${secret}&issuer=${encodeURIComponent(env.appName)}`;

  return { secret, otpAuthUrl };
}

async function enableTwoFactor(adminId, code) {
  const admin = await AdminUser.findById(adminId).select('+twoFactorSecret');
  if (!admin) throw new NotFoundError('Admin user not found');
  if (!admin.twoFactorSecret) {
    throw new ValidationError('Initialize 2FA setup before enabling');
  }
  if (!verifyTotpCode(admin.twoFactorSecret, code)) {
    throw new ValidationError('Invalid 2FA verification code');
  }

  admin.twoFactorEnabled = true;
  await admin.save();

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'admin.2fa_enable',
    targetType: 'AdminUser',
    targetId: String(admin._id),
  });

  return { twoFactorEnabled: true };
}

async function disableTwoFactor(adminId, code) {
  const admin = await AdminUser.findById(adminId).select('+twoFactorSecret');
  if (!admin) throw new NotFoundError('Admin user not found');
  if (!admin.twoFactorEnabled) return { twoFactorEnabled: false };

  if (!verifyTotpCode(admin.twoFactorSecret, code)) {
    throw new ValidationError('Invalid 2FA verification code');
  }

  admin.twoFactorEnabled = false;
  admin.twoFactorSecret = null;
  await admin.save();

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: adminId,
    action: 'admin.2fa_disable',
    targetType: 'AdminUser',
    targetId: String(admin._id),
  });

  return { twoFactorEnabled: false };
}

async function createAdminUser({ email, name, password, role, createdBy }) {
  const cleanEmail = String(email).trim().toLowerCase();
  const exists = await AdminUser.findOne({ email: cleanEmail }).lean();
  if (exists) {
    throw new ConflictError('An admin with this email already exists');
  }

  const passwordHash = await bcrypt.hash(password, env.security.bcryptRounds);
  const admin = await AdminUser.create({
    email: cleanEmail,
    name: String(name).trim(),
    passwordHash,
    role,
    isActive: true,
  });

  await moderationService.logAudit({
    actorType: 'admin',
    actorId: createdBy,
    action: 'admin.create',
    targetType: 'AdminUser',
    targetId: String(admin._id),
    details: { email: cleanEmail, role },
  });

  return {
    id: String(admin._id),
    email: admin.email,
    name: admin.name,
    role: admin.role,
    isActive: admin.isActive,
  };
}

async function assertMainOwner(adminId) {
  const admin = await AdminUser.findById(adminId).lean();
  if (!admin || !admin.isActive || !admin.isMainOwner || String(admin.telegramId) !== String(env.telegram.mainOwnerId)) {
    throw new AuthorizationError('Only the Main Owner can manage administrators');
  }
  return admin;
}

async function addTelegramAdmin({ telegramId, createdBy }) {
  await assertMainOwner(createdBy);
  const cleanTelegramId = String(telegramId || '').trim();
  if (!/^\d{5,20}$/.test(cleanTelegramId)) {
    throw new ValidationError('Telegram numeric ID is invalid');
  }
  if (cleanTelegramId === String(env.telegram.mainOwnerId)) {
    throw new ConflictError('The Main Owner cannot be added as an additional administrator');
  }

  const existing = await AdminUser.findOne({ telegramId: cleanTelegramId });
  if (existing) {
    if (!existing.isActive) {
      existing.isActive = true;
      existing.role = ADMIN_ROLES.ADMIN;
      existing.sessionVersion = (existing.sessionVersion || 0) + 1;
      await existing.save();
      return existing;
    }
    throw new ConflictError('This Telegram user is already an administrator');
  }

  const { User } = require('../users');
  const user = await User.findOne({ telegramId: cleanTelegramId }).lean();
  const owner = await AdminUser.findById(createdBy).lean();
  const syntheticEmail = `telegram_${cleanTelegramId}@nexora.local`;
  const passwordHash = await bcrypt.hash(`tg-admin-${cleanTelegramId}-${crypto.randomBytes(18).toString('hex')}`, env.security.bcryptRounds);
  const admin = await AdminUser.create({
    email: syntheticEmail,
    name: user ? [user.firstName, user.lastName].filter(Boolean).join(' ') || `Telegram ${cleanTelegramId}` : `Telegram ${cleanTelegramId}`,
    telegramId: cleanTelegramId,
    telegramUsername: user?.username || null,
    passwordHash,
    role: ADMIN_ROLES.ADMIN,
    isMainOwner: false,
    isActive: true,
    addedBy: owner?._id || null,
  });

  await moderationService.logAudit({
    actorType: 'admin', actorId: createdBy, action: 'admin.telegram_add',
    targetType: 'AdminUser', targetId: String(admin._id),
    details: { telegramId: cleanTelegramId, username: admin.telegramUsername },
  });

  return admin;
}

async function removeTelegramAdmin({ adminId, createdBy }) {
  await assertMainOwner(createdBy);
  const target = await AdminUser.findById(adminId);
  if (!target) throw new NotFoundError('Administrator not found');
  if (target.isMainOwner || String(target.telegramId) === String(env.telegram.mainOwnerId)) {
    throw new AuthorizationError('The Main Owner cannot be removed or modified');
  }

  target.isActive = false;
  target.sessionVersion = (target.sessionVersion || 0) + 1;
  await target.save();

  await moderationService.logAudit({
    actorType: 'admin', actorId: createdBy, action: 'admin.telegram_remove',
    targetType: 'AdminUser', targetId: String(target._id),
    details: { telegramId: target.telegramId },
  });

  return { telegramId: target.telegramId, isActive: false, revoked: true };
}

async function listAdminUsers() {
  return AdminUser.find({}).sort({ isMainOwner: -1, createdAt: -1 }).lean();
}

async function loginWithTelegramId({ telegramId }) {
  const cleanTelegramId = String(telegramId || '').trim();
  if (!/^\d{5,20}$/.test(cleanTelegramId)) {
    throw new ValidationError('Telegram numeric ID is invalid');
  }
  const admin = await AdminUser.findOne({ telegramId: cleanTelegramId, isActive: true });
  if (!admin) throw new AuthorizationError('Telegram user is not an active administrator');

  await moderationService.logAudit({
    actorType: 'admin', actorId: admin._id, action: 'admin.telegram_login',
    targetType: 'AdminUser', targetId: String(admin._id),
  });

  const tokens = signTokens(admin);
  return {
    admin: { id: String(admin._id), email: admin.email, name: admin.name, role: admin.role, telegramId: admin.telegramId, isMainOwner: admin.isMainOwner, twoFactorEnabled: admin.twoFactorEnabled },
    ...tokens,
  };
}

module.exports = {
  login,
  refreshAccessToken,
  getAdminProfile,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  createAdminUser,
  listAdminUsers,
  assertMainOwner,
  addTelegramAdmin,
  removeTelegramAdmin,
  loginWithTelegramId,
};
