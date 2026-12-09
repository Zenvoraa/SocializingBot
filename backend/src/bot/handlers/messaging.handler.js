'use strict';

const { Markup } = require('telegraf');
const { MESSAGE_TYPE } = require('../../config/constants');
const messagingService = require('../../modules/messaging/messaging.service');
const profilesService = require('../../modules/profiles/profiles.service');
const { Conversation } = require('../../modules/messaging');
const { User } = require('../../modules/users');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');

async function openConversationView(ctx, conversationId) {
  const userId = ctx.state.dbUser._id;
  const conversation = await Conversation.findById(conversationId).lean();
  if (!conversation) {
    return ctx.reply('Conversation not found.', backToMenuKeyboard());
  }

  const otherId = conversation.participants.find((id) => String(id) !== String(userId));
  let partnerLabel = 'Member';
  let partnerPhotoId = null;
  try {
    const pub = await profilesService.getPublicProfile(userId, otherId);
    partnerLabel = `${pub.displayName}, ${pub.age}`;
    partnerPhotoId = pub.photos?.[0]?.fileId || null;
  } catch {
    // Keep generic label
  }

  await messagingService.markConversationRead(userId, conversationId);
  const history = await messagingService.getMessages(userId, conversationId, { limit: 10 });

  const lines = history.items.length
    ? history.items.map((m) => {
        const who = String(m.senderId) === String(userId) ? 'You' : partnerLabel;
        const ts = new Date(m.createdAt).toISOString().slice(11, 16);
        const readMark = String(m.senderId) === String(userId) ? (m.isRead ? ' ✓✓' : ' ✓') : '';
        const body = m.type === MESSAGE_TYPE.TEXT ? m.text : `[${m.type}]`;
        return `[${ts}] <b>${escapeHtml(who)}:</b> ${escapeHtml(body)}${readMark}`;
      })
    : ['<i>No messages yet. Send the first message below!</i>'];

  ctx.session.activeConversationId = String(conversationId);
  ctx.session.awaitingInput = 'msg:reply';

  if (partnerPhotoId && typeof ctx.replyWithPhoto === 'function') {
    await ctx.replyWithPhoto(partnerPhotoId, { caption: `👤 ${partnerLabel}` }).catch(() => {});
  }

  return ctx.reply(
    `💬 <b>Chat with ${escapeHtml(partnerLabel)}</b>\n\n${lines.join('\n')}\n\n` +
      '<i>Type your message or send a photo/voice/document to reply directly.</i>',
    {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('🎁 Send Gift', `gift:pick_for:${otherId}`),
          Markup.button.callback('🔄 Refresh', `msg:open:${conversationId}`),
        ],
        [
          Markup.button.callback('🚫 Block', `mod:block:${otherId}`),
          Markup.button.callback('⚠️ Report', `mod:report:${otherId}:message`),
        ],
        [
          Markup.button.callback('🗑️ Delete Chat', `msg:del:${conversationId}`),
          Markup.button.callback('⬅️ Conversations', 'menu:messages'),
        ],
        [Markup.button.callback('🏠 Main Menu', 'menu:home')],
      ]),
    }
  );
}

function registerMessagingHandlers(bot, requireVerifiedAdult) {
  bot.action('menu:messages', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.activeConversationId = null;
    if (ctx.session.awaitingInput === 'msg:reply') {
      ctx.session.awaitingInput = null;
    }

    const data = await messagingService.listConversations(ctx.state.dbUser._id, { limit: 10 });
    if (!data.items.length) {
      return ctx.reply('💬 You have no private conversations yet. Match with someone first!', {
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔍 Discover People', 'menu:discover')],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ]),
      });
    }

    const buttons = [];
    for (const conv of data.items) {
      const otherId = conv.participants.find(
        (id) => String(id) !== String(ctx.state.dbUser._id)
      );
      const unread = conv.unreadCounts?.[String(ctx.state.dbUser._id)] || 0;
      let label = 'Chat';
      try {
        const pub = await profilesService.getPublicProfile(ctx.state.dbUser._id, otherId);
        label = `${pub.displayName}`;
      } catch {
        // Fallback label
      }
      const badge = unread > 0 ? ` (${unread} new)` : '';
      buttons.push([
        Markup.button.callback(`💬 ${label}${badge}`, `msg:open:${conv._id}`),
      ]);
    }
    buttons.push([Markup.button.callback('🏠 Main Menu', 'menu:home')]);

    return ctx.reply('💬 <b>Your Conversations</b>:', {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(buttons),
    });
  });

  bot.action(/^msg:with:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const conv = await messagingService.getOrCreateConversation(
      ctx.state.dbUser._id,
      ctx.match[1]
    );
    return openConversationView(ctx, conv._id);
  });

  bot.action(/^msg:open:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    return openConversationView(ctx, ctx.match[1]);
  });

  bot.action(/^msg:del:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx, 'Conversation deleted');
    await messagingService.deleteConversationForUser(ctx.state.dbUser._id, ctx.match[1]);
    ctx.session.activeConversationId = null;
    ctx.session.awaitingInput = null;
    return ctx.reply('🗑️ Conversation deleted for your view.', backToMenuKeyboard());
  });
}

async function handlePrivateMessageReply(ctx, bot) {
  if (ctx.session.awaitingInput !== 'msg:reply' || !ctx.session.activeConversationId) {
    return false;
  }

  let type = MESSAGE_TYPE.TEXT;
  let text = ctx.message?.text?.trim() || '';
  let mediaFileId = null;

  if (ctx.message?.photo?.length) {
    type = MESSAGE_TYPE.IMAGE;
    mediaFileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
    text = ctx.message.caption || '';
  } else if (ctx.message?.voice) {
    type = MESSAGE_TYPE.VOICE;
    mediaFileId = ctx.message.voice.file_id;
  } else if (ctx.message?.document) {
    type = MESSAGE_TYPE.MEDIA;
    mediaFileId = ctx.message.document.file_id;
    text = ctx.message.caption || '';
  } else if (!text) {
    await ctx.reply('⚠️ Unsupported attachment type.');
    return true;
  }

  const saved = await messagingService.sendMessage({
    senderId: ctx.state.dbUser._id,
    conversationId: ctx.session.activeConversationId,
    type,
    text,
    mediaFileId,
  });

  const recipient = await User.findById(saved.recipientId).lean();
  let senderLabel = 'Your match';
  try {
    const pub = await profilesService.getPublicProfile(saved.recipientId, ctx.state.dbUser._id);
    senderLabel = pub.displayName;
  } catch {
    // Keep anonymous fallback
  }

  if (recipient?.telegramId) {
    await bot.telegram.sendChatAction(recipient.telegramId, 'typing').catch(() => {});
    const replyMarkup = Markup.inlineKeyboard([
      [Markup.button.callback('💬 Reply', `msg:open:${saved.conversationId}`)],
    ]);

    if (type === MESSAGE_TYPE.TEXT) {
      await bot.telegram
        .sendMessage(
          recipient.telegramId,
          `💌 <b>${escapeHtml(senderLabel)}:</b> ${escapeHtml(saved.text)}`,
          { parse_mode: 'HTML', ...replyMarkup }
        )
        .catch(() => {});
    } else if (type === MESSAGE_TYPE.IMAGE && mediaFileId) {
      await bot.telegram
        .sendPhoto(recipient.telegramId, mediaFileId, {
          caption: `💌 ${senderLabel}: ${saved.text || 'Sent a photo'}`,
          ...replyMarkup,
        })
        .catch(() => {});
    } else if (type === MESSAGE_TYPE.VOICE && mediaFileId) {
      await bot.telegram
        .sendVoice(recipient.telegramId, mediaFileId, {
          caption: `🎤 Voice message from ${senderLabel}`,
          ...replyMarkup,
        })
        .catch(() => {});
    } else if (mediaFileId) {
      await bot.telegram
        .sendDocument(recipient.telegramId, mediaFileId, {
          caption: `📎 Attachment from ${senderLabel}`,
          ...replyMarkup,
        })
        .catch(() => {});
    }
  }

  await ctx.reply('✅ Delivered.', {
    ...Markup.inlineKeyboard([
      [Markup.button.callback('⬅️ Back to Chat', `msg:open:${saved.conversationId}`)],
      [Markup.button.callback('🏠 Main Menu', 'menu:home')],
    ]),
  });
  return true;
}

module.exports = {
  openConversationView,
  registerMessagingHandlers,
  handlePrivateMessageReply,
};
