'use strict';

module.exports = {
  seedService: require('./seed.service'),
  usersService: require('../modules/users/users.service'),
  profilesService: require('../modules/profiles/profiles.service'),
  matchingService: require('../modules/matching/matching.service'),
  randomChatService: require('../modules/random-chat/randomChat.service'),
  messagingService: require('../modules/messaging/messaging.service'),
  walletService: require('../modules/wallet/wallet.service'),
  coinsService: require('../modules/coins/coins.service'),
  paymentsService: require('../modules/payments/payments.service'),
  subscriptionsService: require('../modules/subscriptions/subscriptions.service'),
  giftsService: require('../modules/gifts/gifts.service'),
  referralsService: require('../modules/referrals/referrals.service'),
  notificationsService: require('../modules/notifications/notifications.service'),
  moderationService: require('../modules/moderation/moderation.service'),
  adminAuthService: require('../modules/admin/adminAuth.service'),
  adminService: require('../modules/admin/admin.service'),
  analyticsService: require('../modules/admin/analytics.service'),
};
