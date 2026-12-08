'use strict';

const path = require('path');
const express = require('express');
const { configureSecurityMiddlewares } = require('./middlewares/security');
const { attachRequestId, httpLogger } = require('./middlewares/requestLogger');
const { createRateLimiter } = require('./middlewares/rateLimiter');
const notFoundHandler = require('./middlewares/notFound');
const errorHandler = require('./middlewares/errorHandler');
const apiRoutes = require('./routes');

function createApp(options = {}) {
  const app = express();

  app.use(attachRequestId);
  configureSecurityMiddlewares(app);
  app.use(httpLogger);

  if (options.webhookMiddleware) {
    app.use(options.webhookMiddleware);
  }

  app.use(
    '/uploads',
    express.static(path.resolve(__dirname, '../uploads'), {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    })
  );

  app.use(express.json({ limit: '3mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use('/api', createRateLimiter());
  app.use('/api/v1', apiRoutes);
  app.use('/health', require('./routes/health.routes'));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

module.exports = {
  createApp,
};
