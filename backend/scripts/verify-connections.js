'use strict';

const { database, redis, logger } = require('../src/config');

async function verify() {
  let exitCode = 0;

  try {
    await database.connectDatabase();
    const dbHealth = await database.checkDatabaseHealth();
    logger.info('MongoDB verification result', dbHealth);
    if (dbHealth.status !== 'up') {
      exitCode = 1;
    }
  } catch (err) {
    logger.error('MongoDB verification failed', { error: err.message });
    exitCode = 1;
  }

  try {
    await redis.connectRedis();
    const redisHealth = await redis.checkRedisHealth();
    logger.info('Redis verification result', redisHealth);
    if (redisHealth.status !== 'up') {
      exitCode = 1;
    }
  } catch (err) {
    logger.error('Redis verification failed', { error: err.message });
    exitCode = 1;
  }

  await redis.disconnectRedis().catch(() => {});
  await database.disconnectDatabase().catch(() => {});
  process.exit(exitCode);
}

verify();
