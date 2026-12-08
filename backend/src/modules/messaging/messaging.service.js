'use strict';

const {
  MESSAGE_TYPE,
  NOTIFICATION_TYPE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
} = require('../../utils/AppError');
const { buildPairKey } = require('../../utils/pairKey');
const { parsePagination, buildPaginationMeta } = require('../../utils/pagination');
const { Conversation, Message } = require('./index');
const moderationService = require('../moderation/moderation.service');
const usersService = require('../users/users.service');
const { User } = require('../users');
const notificationsService = require('../notifications/notifications.service');

let ioInstance = null;

function registerMessagingSocket(io) {
  ioInstance = io;
}

async function getOrCreateConversation(userA, userB, matchId = null) {
  const pairKey = buildPairKey(userA, userB);
  const existing = await Conversation.findOne({ pairKey });
  if (existing) {
    if (matchId && !existing.matchId) {
      existing.matchId = matchId;
      await existing.save();
    }
    return existing;
  }

  return Conversation.create({
    participants: [userA, userB],
    pairKey,
    matchId,
    unreadCounts: {
      [String(userA)]: 0,
      [String(userB)]: 0,
    },
  });
}

async function sendMessage({
  senderId,
  conversationId,
  type = MESSAGE_TYPE.TEXT,
  text = '',
  mediaFileId = null,
  mediaUrl = null,
  giftId = null,
}) {
  await usersService.assertDatingEligible(senderId);

  const conversation = await Conversation.findById(conversationId);
  if (!conversation) {
    throw new NotFoundError('Conversation not found');
  }

  const isParticipant = conversation.participants.some((id) => String(id) === String(senderId));
  if (!isParticipant) {
    throw new AuthorizationError('You are not a participant in this conversation');
  }

  const recipientId = conversation.participants.find((id) => String(id) !== String(senderId));
  const blocked = await moderationService.isBlockedBetween(senderId, recipientId);
  if (blocked) {
    throw new AuthorizationError('Cannot send messages to a blocked user');
  }

  const recipient = await User.findById(recipientId).lean();
  if (!recipient || recipient.privacySettings?.allowDirectMessages === false) {
    throw new AuthorizationError('Recipient is not accepting direct messages');
  }

  if (type === MESSAGE_TYPE.TEXT && (!text || !String(text).trim())) {
    throw new ValidationError('Text message content cannot be empty');
  }

  const message = await Message.create({
    conversationId: conversation._id,
    senderId,
    recipientId,
    type,
    text: String(text || '').trim(),
    mediaFileId,
    mediaUrl,
    giftId,
    deliveredAt: new Date(),
  });

  const currentUnread = conversation.unreadCounts?.get(String(recipientId)) || 0;
  conversation.unreadCounts.set(String(recipientId), currentUnread + 1);
  conversation.lastMessageAt = message.createdAt;
  conversation.lastMessagePreview =
    type === MESSAGE_TYPE.TEXT ? message.text.slice(0, 120) : `[${type}]`;
  conversation.deletedFor = [];
  await conversation.save();

  if (ioInstance) {
    ioInstance.to(`user:${String(recipientId)}`).emit('message:new', {
      conversationId: String(conversation._id),
      messageId: String(message._id),
      senderId: String(senderId),
      type: message.type,
      text: message.text,
      createdAt: message.createdAt,
    });
  }

  await notificationsService.notifyUser({
    userId: recipientId,
    type: NOTIFICATION_TYPE.MESSAGE,
    title: 'New Private Message',
    body: type === MESSAGE_TYPE.TEXT ? message.text.slice(0, 80) : `Sent a ${type} attachment`,
    data: { conversationId: String(conversation._id), messageId: String(message._id) },
  });

  return message;
}

async function listConversations(userId, query = {}) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {
    participants: userId,
    deletedFor: { $ne: userId },
  };

  const [items, total] = await Promise.all([
    Conversation.find(filter).sort({ lastMessageAt: -1, updatedAt: -1 }).skip(skip).limit(limit).lean(),
    Conversation.countDocuments(filter),
  ]);

  return {
    items,
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function getMessages(userId, conversationId, query = {}) {
  const conversation = await Conversation.findById(conversationId).lean();
  if (!conversation) throw new NotFoundError('Conversation not found');

  const isParticipant = conversation.participants.some((id) => String(id) === String(userId));
  if (!isParticipant) throw new AuthorizationError('Access denied');

  const { page, limit, skip } = parsePagination(query, { limit: 30, maxLimit: 100 });
  const filter = {
    conversationId,
    deletedFor: { $ne: userId },
  };

  const [items, total] = await Promise.all([
    Message.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Message.countDocuments(filter),
  ]);

  return {
    items: items.reverse(),
    pagination: buildPaginationMeta({ page, limit, total }),
  };
}

async function markConversationRead(userId, conversationId) {
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new NotFoundError('Conversation not found');

  const isParticipant = conversation.participants.some((id) => String(id) === String(userId));
  if (!isParticipant) throw new AuthorizationError('Access denied');

  const now = new Date();
  await Message.updateMany(
    { conversationId, recipientId: userId, isRead: false },
    { $set: { isRead: true, readAt: now } }
  );

  conversation.unreadCounts.set(String(userId), 0);
  await conversation.save();

  if (ioInstance) {
    const otherId = conversation.participants.find((id) => String(id) !== String(userId));
    ioInstance.to(`user:${String(otherId)}`).emit('message:read', {
      conversationId: String(conversation._id),
      readBy: String(userId),
      readAt: now,
    });
  }

  return { readAt: now };
}

async function deleteConversationForUser(userId, conversationId) {
  const conversation = await Conversation.findById(conversationId);
  if (!conversation) throw new NotFoundError('Conversation not found');

  const isParticipant = conversation.participants.some((id) => String(id) === String(userId));
  if (!isParticipant) throw new AuthorizationError('Access denied');

  await Conversation.updateOne(
    { _id: conversationId },
    { $addToSet: { deletedFor: userId } }
  );
  await Message.updateMany(
    { conversationId },
    { $addToSet: { deletedFor: userId } }
  );

  return { deleted: true };
}

function emitTypingIndicator({ conversationId, senderId, recipientId, isTyping = true }) {
  if (!ioInstance) return;
  ioInstance.to(`user:${String(recipientId)}`).emit('message:typing', {
    conversationId: String(conversationId),
    senderId: String(senderId),
    isTyping: Boolean(isTyping),
  });
}

module.exports = {
  registerMessagingSocket,
  getOrCreateConversation,
  sendMessage,
  listConversations,
  getMessages,
  markConversationRead,
  deleteConversationForUser,
  emitTypingIndicator,
};
