'use strict';

const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const adminRoutes = require('./admin.routes');
const platformRoutes = require('./platform.routes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/admin', adminRoutes);
router.use('/platform', platformRoutes);

router.get('/', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'PulseMatch API v1',
    version: '1.1.0',
  });
});

module.exports = router;
