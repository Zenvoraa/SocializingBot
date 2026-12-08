'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { AuthenticationError, AuthorizationError } = require('../utils/AppError');
const { timingSafeCompare } = require('../utils/crypto');
const { AdminUser } = require('../modules/users');

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('Missing or invalid Authorization header');
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AuthenticationError('Empty authentication token');
  }
  return token;
}

async function authenticateAdmin(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    const payload = jwt.verify(token, env.security.jwtAccessSecret);
    if (!payload.role || !payload.sub) {
      return next(new AuthenticationError('Admin credentials required'));
    }

    const admin = await AdminUser.findById(payload.sub).select('isActive role email name telegramId isMainOwner sessionVersion').lean();
    if (!admin || !admin.isActive) {
      return next(new AuthorizationError('Admin account is inactive or no longer exists'));
    }
    if ((payload.sessionVersion || 0) !== (admin.sessionVersion || 0)) {
      return next(new AuthorizationError('Admin session has been revoked'));
    }

    req.admin = {
      ...payload,
      role: admin.role,
      email: admin.email,
      name: admin.name,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

function authorizeRoles(...allowedRoles) {
  return function roleGuard(req, _res, next) {
    if (!req.admin) {
      return next(new AuthenticationError('Admin session required'));
    }
    if (!allowedRoles.includes(req.admin.role)) {
      return next(new AuthorizationError('You do not have permission to perform this action'));
    }
    return next();
  };
}

function signUserToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      telegramId: String(user.telegramId),
      scope: 'user',
    },
    env.security.jwtAccessSecret,
    { expiresIn: '1d' }
  );
}

function authenticateUser(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    const payload = jwt.verify(token, env.security.jwtAccessSecret);
    if (payload.scope !== 'user' || !payload.sub) {
      return next(new AuthenticationError('User token required'));
    }
    req.user = payload;
    return next();
  } catch (err) {
    return next(err);
  }
}

function verifyTelegramWebAppInitData(initDataRaw, botToken) {
  if (!initDataRaw || !botToken || botToken.startsWith('replace_with_')) {
    return null;
  }
  const params = new URLSearchParams(String(initDataRaw));
  const hash = params.get('hash');
  if (!hash) return null;

  params.delete('hash');
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

  if (!timingSafeCompare(expectedHash, hash)) {
    return null;
  }

  try {
    const userJson = params.get('user');
    return userJson ? JSON.parse(userJson) : null;
  } catch {
    return null;
  }
}

/**
 * Protects /platform/users/register from unauthenticated account takeover.
 * Requires either a valid Telegram WebApp initData signature OR a valid
 * X-Internal-Key matching INTERNAL_SERVICE_SECRET (with test/dev fallback only
 * when neither secret nor bot token is configured in non-production).
 */
function authenticatePlatformBootstrap(req, _res, next) {
  const internalKey = req.headers['x-internal-key'];
  const configuredSecret = env.security.internalServiceSecret;

  if (configuredSecret && !configuredSecret.startsWith('replace_with_')) {
    if (internalKey && timingSafeCompare(internalKey, configuredSecret)) {
      return next();
    }
  }

  const initData = req.headers['x-telegram-init-data'] || req.body?.initData;
  if (initData) {
    const tgUser = verifyTelegramWebAppInitData(initData, env.telegram.botToken);
    if (tgUser && String(tgUser.id) === String(req.body?.telegramId)) {
      return next();
    }
    return next(new AuthenticationError('Invalid Telegram initData signature'));
  }

  const hasBotToken =
    env.telegram.botToken && !env.telegram.botToken.startsWith('replace_with_');
  const hasInternalSecret =
    configuredSecret && !configuredSecret.startsWith('replace_with_');

  if (env.isProduction || hasBotToken || hasInternalSecret) {
    return next(
      new AuthenticationError(
        'Missing valid X-Internal-Key or Telegram initData authentication'
      )
    );
  }

  return next();
}

module.exports = {
  authenticateAdmin,
  authorizeRoles,
  signUserToken,
  authenticateUser,
  verifyTelegramWebAppInitData,
  authenticatePlatformBootstrap,
};
