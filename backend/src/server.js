'use strict';

const http = require('http');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const { env, logger, database, redis } = require('./config');
const { createApp } = require('./app');
const { createBot } = require('./bot');
const { startWorkers } = require('./workers');
const { seedDefaults } = require('./services/seed.service');
const { registerMessagingSocket, emitTypingIndicator } = require('./modules/messaging/messaging.service');
const { registerNotificationTransport } = require('./modules/notifications/notifications.service');

async function bootstrap() {
  await database.connectDatabase();
  await redis.connectRedis();
  await seedDefaults();

  const bot = createBot();
  let webhookMiddleware = null;

  if (bot && env.telegram.useWebhook && env.telegram.webhookDomain) {
    const webhookPath = '/telegram/webhook';
    webhookMiddleware = bot.webhookCallback(webhookPath, {
      secretToken: env.telegram.webhookSecret || undefined,
    });
  }

  const app = createApp({ webhookMiddleware });
  const server = http.createServer(app);

  const io = new Server(server, {
    cors: {
      origin: env.adminUrl.split(',').map((o) => o.trim()),
      credentials: true,
    },
  });

  registerMessagingSocket(io);
  registerNotificationTransport({ io });

  io.on('connection', (socket) => {
    const userId = socket.handshake.auth?.userId;
    if (userId) {
      socket.join(`user:${String(userId)}`);
    }

    const adminToken = socket.handshake.auth?.token;
    if (adminToken) {
      try {
        const decoded = jwt.verify(adminToken, env.security.jwtAccessSecret);
        if (decoded && decoded.role) {
          socket.join('admins');
        }
      } catch {
        // Ignore invalid socket admin token
      }
    }

    socket.on('typing', (payload) => {
      if (userId && payload?.conversationId && payload?.recipientId) {
        emitTypingIndicator({
          conversationId: payload.conversationId,
          senderId: userId,
          recipientId: payload.recipientId,
          isTyping: payload.isTyping !== false,
        });
      }
    });

    socket.on('disconnect', () => {
      logger.debug('Socket.IO client disconnected', { socketId: socket.id });
    });
  });

  const workers = startWorkers();

  await new Promise((resolve) => {
    server.listen(env.port, () => {
      logger.info(`${env.appName} backend listening on port ${env.port}`, {
        env: env.nodeEnv,
      });
      resolve();
    });
  });

  if (bot) {
    if (env.telegram.useWebhook && env.telegram.webhookDomain) {
      const domain = env.telegram.webhookDomain.replace(/\/+$/, '');
      await bot.telegram.setWebhook(`${domain}/telegram/webhook`, {
        secret_token: env.telegram.webhookSecret || undefined,
      });
      logger.info('Telegram bot webhook configured');
    } else {
      bot
        .launch()
        .then(() => logger.info('Telegram bot polling started'))
        .catch((err) => logger.error('Telegram bot launch failed', { error: err.message }));
    }
  }

  let isShuttingDown = false;
  async function shutdown(signal) {
    if (isShuttingDown) return;
    isShuttingDown = true;
    logger.info(`Received ${signal}; shutting down gracefully...`);

    try {
      if (bot) {
        bot.stop(signal);
      }
      await workers.stop();
      await new Promise((resolve) => io.close(() => resolve()));
      await new Promise((resolve) => server.close(() => resolve()));
      await redis.disconnectRedis();
      await database.disconnectDatabase();
      logger.info('Graceful shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error('Error during graceful shutdown', { error: err.message });
      process.exit(1);
    }
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
  bootstrap().catch((err) => {
    logger.error('Fatal startup error', { error: err.message, stack: err.stack });
    process.exit(1);
  });
}

module.exports = {
  bootstrap,
};
