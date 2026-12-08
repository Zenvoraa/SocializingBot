'use strict';

const { NOTIFICATION_TYPE } = require('../../config/constants');
const { logger } = require('../../config/logger');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const Notification = require('./notification.model');
const { User, PlatformSetting } = require('../users');
const { translateBotText } = require('../../i18n/translations');

let socketServer = null;
let telegramNotifier = null;

function registerNotificationTransport({ io = null, sendTelegramMessage = null } = {}) {
  if (io) socketServer = io;
  if (sendTelegramMessage) telegramNotifier = sendTelegramMessage;
}

function shouldDeliverTelegram(user, type) {
  if (!user || !user.notificationSettings) return true;
  if (type === NOTIFICATION_TYPE.MATCH) return user.notificationSettings.matches !== false;
  if (type === NOTIFICATION_TYPE.MESSAGE) return user.notificationSettings.messages !== false;
  if (type === NOTIFICATION_TYPE.GIFT) return user.notificationSettings.gifts !== false;
  if (type === NOTIFICATION_TYPE.REWARD) return user.notificationSettings.promotions !== false;
  return user.notificationSettings.system !== false;
}

async function notifyUser({
  userId,
  type = NOTIFICATION_TYPE.SYSTEM,
  title,
  body,
  data = {},
  sendTelegram = true,
}) {
  const notification = await Notification.create({
    userId,
    type,
    title,
    body,
    data,
  });

  if (socketServer) {
    socketServer.to(`user:${String(userId)}`).emit('notification', {
      id: String(notification._id),
      type,
      title,
      body,
      data,
      createdAt: notification.createdAt,
    });
  }

  if (sendTelegram && telegramNotifier) {
    try {
      const user = await User.findById(userId).lean();
      if (user && user.telegramId && shouldDeliverTelegram(user, type)) {
        const notificationText = translateBotText(user.languageCode, `${title}\n\n${body}`);
        await telegramNotifier(user.telegramId, notificationText, data);
        notification.deliveredViaTelegram = true;
        await notification.save();
      }
    } catch (err) {
      logger.warn('Failed to push Telegram notification', {
        userId: String(userId),
        error: err.message,
      });
    }
  }

  return notification;
}

async function listUserNotifications(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { userId };
  if (query.unreadOnly === true || query.unreadOnly === 'true') {
    filter.isRead = false;
  }

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ userId, isRead: false }),
  ]);

  return {
    items,
    unreadCount,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function markAsRead(userId, notificationId = null) {
  const filter = { userId, isRead: false };
  if (notificationId) {
    filter._id = notificationId;
  }
  const result = await Notification.updateMany(filter, {
    $set: { isRead: true, readAt: new Date() },
  });
  return result.modifiedCount || 0;
}

async function notifyAdmins({ title, body, data = {} }) {
  if (socketServer) {
    socketServer.to('admins').emit('admin:notification', {
      title,
      body,
      data,
      createdAt: new Date().toISOString(),
    });
  }

  if (telegramNotifier) {
    try {
      const setting = await PlatformSetting.findOne({ key: 'admin_notification_chat_ids' }).lean();
      const chatIds = Array.isArray(setting?.value) ? setting.value : [];
      for (const chatId of chatIds) {
        if (!chatId) continue;
        await telegramNotifier(String(chatId), `🔔 ${title}\n\n${body}`, data).catch(() => null);
      }
    } catch (err) {
      logger.warn('Failed to push admin Telegram notification', { error: err.message });
    }
  }
}

module.exports = {
  registerNotificationTransport,
  notifyUser,
  notifyAdmins,
  listUserNotifications,
  markAsRead,
};
