'use strict';

const { Markup } = require('telegraf');
const { env } = require('../../config/env');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');
const { t } = require('../../i18n/translations');

const SUPPORT_INPUT = 'support:message';
const SUPPORT_REPLY_PREFIX = 'support:reply:';

function isOwner(ctx) {
  return String(ctx.from?.id || '') === String(env.telegram.mainOwnerId || '');
}

function registerSupportHandlers(bot) {
  bot.action('menu:support', async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.awaitingInput = SUPPORT_INPUT;
    return ctx.reply(t(ctx, 'Send your message, suggestion, or feedback.'), {
      ...Markup.inlineKeyboard([[Markup.button.callback(t(ctx, 'main_menu'), 'support:cancel')]]),
    });
  });

  bot.action('support:cancel', async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.awaitingInput = null;
    return ctx.reply(t(ctx, 'main_menu'), Markup.inlineKeyboard([[Markup.button.callback(t(ctx, 'main_menu'), 'menu:home')]]));
  });

  bot.action(/^support:reply:(\d{5,20})$/, async (ctx) => {
    await safeAnswerCb(ctx);
    if (!isOwner(ctx)) return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '⛔ فقط مالک اصلی می‌تواند به پیام‌های پشتیبانی پاسخ دهد.' : '⛔ Only the Main Owner can reply to support requests.');
    const targetTelegramId = ctx.match[1];
    ctx.session.awaitingInput = `${SUPPORT_REPLY_PREFIX}${targetTelegramId}`;
    return ctx.reply(t(ctx, 'Send the reply you want to deliver to this user.'));
  });
}

async function handleSupportMessage(ctx) {
  const step = ctx.session?.awaitingInput;
  if (!step || (step !== SUPPORT_INPUT && !step.startsWith(SUPPORT_REPLY_PREFIX))) return false;

  if (step.startsWith(SUPPORT_REPLY_PREFIX)) {
    if (!isOwner(ctx)) {
      ctx.session.awaitingInput = null;
      return true;
    }
    const targetTelegramId = step.slice(SUPPORT_REPLY_PREFIX.length);
    const messageText = ctx.message?.text?.trim() || ctx.message?.caption?.trim() || '';
    if (!messageText && !ctx.message) return true;
    try {
      if (ctx.message?.text) {
        await ctx.telegram.sendMessage(targetTelegramId, `💬 ${t(ctx, 'Your message from Nexora support:')}\n\n${escapeHtml(messageText)}`, { parse_mode: 'HTML' });
      } else {
        await ctx.telegram.copyMessage(targetTelegramId, ctx.chat.id, ctx.message.message_id);
        if (messageText) await ctx.telegram.sendMessage(targetTelegramId, `💬 ${t(ctx, 'Your message from Nexora support:')}\n\n${escapeHtml(messageText)}`, { parse_mode: 'HTML' });
      }
      ctx.session.awaitingInput = null;
      await ctx.reply(t(ctx, 'Support reply sent.'));
    } catch (error) {
      ctx.session.awaitingInput = null;
      await ctx.reply(t(ctx, 'Support reply could not be delivered.'));
    }
    return true;
  }

  const user = ctx.state.dbUser;
  const messageText = ctx.message?.text?.trim() || ctx.message?.caption?.trim() || '';
  if (!ctx.message || (!messageText && !ctx.message.photo && !ctx.message.document && !ctx.message.video && !ctx.message.voice && !ctx.message.audio && !ctx.message.sticker)) {
    await ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'لطفاً متن یا یک فایل قابل ارسال بفرستید.' : 'Please send text or a supported attachment.');
    return true;
  }

  const userName = [ctx.from?.first_name, ctx.from?.last_name].filter(Boolean).join(' ') || 'Unknown';
  const userTag = ctx.from?.username ? `@${ctx.from.username}` : 'No username';
  const details = [
    `📩 <b>${escapeHtml(t(ctx, 'Support request from'))}</b>`,
    `👤 ${escapeHtml(userName)} (${escapeHtml(userTag)})`,
    `🆔 <code>${escapeHtml(String(ctx.from.id))}</code>`,
    `🌐 ${escapeHtml(user?.languageCode || 'en')}`,
  ];
  if (ctx.message.text) details.push('', escapeHtml(messageText));

  try {
    await ctx.telegram.sendMessage(env.telegram.mainOwnerId, details.join('\n'), {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([[
        Markup.button.callback(`${t('en', 'Reply to user')} · ${String(ctx.from.id)}`, `${SUPPORT_REPLY_PREFIX}${ctx.from.id}`),
      ]]),
    });
    if (!ctx.message.text) {
      await ctx.telegram.copyMessage(env.telegram.mainOwnerId, ctx.chat.id, ctx.message.message_id);
    }
    ctx.session.awaitingInput = null;
    await ctx.reply(t(ctx, 'Your support message has been sent to the administrator.'));
  } catch (error) {
    await ctx.reply(t(ctx, 'Your support request could not be delivered. Please try again later.'));
  }
  return true;
}

module.exports = { registerSupportHandlers, handleSupportMessage };
