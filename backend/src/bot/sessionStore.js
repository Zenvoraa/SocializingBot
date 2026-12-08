'use strict';

const { getRedisClient } = require('../config/redis');

const SESSION_TTL_SEC = 60 * 60 * 24 * 7; // 7 days

function createBotSessionMiddleware(injectedRedis = null) {
  const memoryStore = new Map();

  return async function botSessionMiddleware(ctx, next) {
    const userId = ctx.from?.id;
    if (!userId) {
      ctx.session = {};
      return next();
    }

    const key = `tg:session:${userId}`;
    const redis = injectedRedis || getRedisClient();
    const useRedis = Boolean(redis && redis.status === 'ready');

    let sessionData = {};
    if (useRedis) {
      try {
        const raw = await redis.get(key);
        if (raw) {
          sessionData = JSON.parse(raw);
        }
      } catch {
        sessionData = memoryStore.get(key) || {};
      }
    } else {
      sessionData = memoryStore.get(key) || {};
    }

    ctx.session = sessionData;
    await next();

    const serialized = JSON.stringify(ctx.session || {});
    memoryStore.set(key, ctx.session || {});
    if (useRedis) {
      try {
        await redis.set(key, serialized, 'EX', SESSION_TTL_SEC);
      } catch {
        // Fallback already stored in memoryStore
      }
    }
  };
}

module.exports = {
  createBotSessionMiddleware,
};
