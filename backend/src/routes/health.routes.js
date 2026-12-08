'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const { checkDatabaseHealth } = require('../config/database');
const { checkRedisHealth } = require('../config/redis');
const { env } = require('../config/env');

const router = express.Router();

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [mongodb, redis] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);

    const isHealthy = mongodb.status === 'up' && redis.status === 'up';
    const statusCode = isHealthy ? 200 : 503;

    res.status(statusCode).json({
      success: isHealthy,
      status: isHealthy ? 'ok' : 'degraded',
      service: env.appName,
      environment: env.nodeEnv,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      dependencies: {
        mongodb,
        redis,
      },
    });
  })
);

router.get('/live', (_req, res) => {
  res.status(200).json({
    success: true,
    status: 'alive',
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
