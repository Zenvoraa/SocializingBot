'use strict';

const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const { env } = require('../config/env');
const { getRedisClient } = require('../config/redis');
const { RateLimitError } = require('../utils/AppError');

function createRateLimiter(options = {}) {
  const windowMs = options.windowMs || env.rateLimit.windowMs;
  const max = options.max || env.rateLimit.maxRequests;
  const prefix = options.prefix || 'rl:api:';

  let store;
  try {
    const client = getRedisClient();
    if (client && client.status === 'ready') {
      store = new RedisStore({
        sendCommand: (...args) => client.call(...args),
        prefix,
      });
    }
  } catch {
    // Fallback to in-memory store when Redis is unavailable
    store = undefined;
  }

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    store,
    handler: (_req, _res, next) => {
      next(new RateLimitError());
    },
  });
}

module.exports = {
  createRateLimiter,
};
