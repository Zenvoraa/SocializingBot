'use strict';

const Redis = require('ioredis');
const { env } = require('./env');
const { logger } = require('./logger');

let redisClient = null;

function createRedisClient(url = env.redis.url) {
  const client = new Redis(url, {
    keyPrefix: env.redis.keyPrefix,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: true,
    connectTimeout: 5000,
    retryStrategy(times) {
      if (times > 5) {
        logger.error('Redis max reconnection attempts reached', { attempts: times });
        return null;
      }
      return Math.min(times * 250, 2000);
    },
  });

  client.on('connect', () => {
    logger.info('Redis socket connected');
  });

  client.on('ready', () => {
    logger.info('Redis client ready');
  });

  client.on('error', (err) => {
    logger.error('Redis error', { error: err.message });
  });

  client.on('close', () => {
    logger.warn('Redis connection closed');
  });

  return client;
}

function getRedisClient() {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
}

async function connectRedis() {
  const client = getRedisClient();
  if (client.status === 'ready') {
    return client;
  }
  if (client.status === 'wait') {
    await client.connect();
  }
  await client.ping();
  return client;
}

async function disconnectRedis() {
  if (redisClient && redisClient.status !== 'end') {
    await redisClient.quit();
    redisClient = null;
    logger.info('Redis connection closed gracefully');
  }
}

async function checkRedisHealth() {
  try {
    const client = getRedisClient();
    if (client.status !== 'ready') {
      return { status: 'down', connectionStatus: client.status };
    }
    const start = Date.now();
    const pong = await client.ping();
    return {
      status: pong === 'PONG' ? 'up' : 'degraded',
      latencyMs: Date.now() - start,
      connectionStatus: client.status,
    };
  } catch (err) {
    return {
      status: 'down',
      error: err.message,
      connectionStatus: redisClient ? redisClient.status : 'uninitialized',
    };
  }
}

module.exports = {
  createRedisClient,
  getRedisClient,
  connectRedis,
  disconnectRedis,
  checkRedisHealth,
};
