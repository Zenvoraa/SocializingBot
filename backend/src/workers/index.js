'use strict';

const cron = require('node-cron');
const { logger } = require('../config/logger');
const subscriptionsService = require('../modules/subscriptions/subscriptions.service');
const randomChatService = require('../modules/random-chat/randomChat.service');

function startWorkers() {
  const tasks = [];

  // Every 5 minutes: expire overdue VIP subscriptions and send renewal notices
  tasks.push(
    cron.schedule('*/5 * * * *', async () => {
      try {
        const expired = await subscriptionsService.expireDueSubscriptions();
        const reminded = await subscriptionsService.sendRenewalReminders();
        if (expired > 0 || reminded > 0) {
          logger.info('Subscription worker cycle completed', { expired, reminded });
        }
      } catch (err) {
        logger.error('Subscription worker error', { error: err.message });
      }
    })
  );

  // Every 1 minute: clean expired random chat queue entries
  tasks.push(
    cron.schedule('* * * * *', async () => {
      try {
        await randomChatService.cleanupStaleQueueEntries();
      } catch (err) {
        logger.debug('Queue cleanup skipped', { error: err.message });
      }
    })
  );

  logger.info('Background workers started', { count: tasks.length });

  return {
    stop: async () => {
      for (const task of tasks) {
        task.stop();
      }
      logger.info('Background workers stopped');
    },
  };
}

module.exports = {
  startWorkers,
};
