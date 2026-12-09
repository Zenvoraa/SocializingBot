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
    return ctx.reply(t(ctx, 'support_prompt'), {
      ...Markup.inlineKeyboard([[Markup.button.callback(t(ctx, 'main_menu'), 'support:cancel')]]),
    });
  });

  bot.action('support:cancel', async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.awaitingInput = null;
    return ctx.reply(t(ctx, 'main_menu'), Markup.inlineKeyboard([[Markup.button.callback(t(ctx, 'main_menu'), 'menu:home')]]));
  });

  bot.action(/^support:reply:(\d{5,20}):(en|fa)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    if (!isOwner(ctx)) return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '⛔ فقط مالک اصلی می‌تواند به پیام‌های پشتیبانی پاسخ دهد.' : '⛔ Only the Main Owner can reply to support requests.');
    ctx.session.awaitingInput = `${SUPPORT_REPLY_PREFIX}${ctx.match[1]}:${ctx.match[2]}`;
    return ctx.reply(t(ctx, 'support_reply_prompt'));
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
    const [targetTelegramId, targetLanguage] = step.slice(SUPPORT_REPLY_PREFIX.length).split(':');
    const messageText = ctx.message?.text?.trim() || ctx.message?.caption?.trim() || '';
    if (!ctx.message) return true;
    try {
      if (ctx.message.text) {
        await ctx.telegram.sendMessage(targetTelegramId, `💬 ${t(targetLanguage, 'support_reply_prefix')}\n\n${escapeHtml(messageText)}`, { parse_mode: 'HTML' });
      } else {
        await ctx.telegram.copyMessage(targetTelegramId, ctx.chat.id, ctx.message.message_id);
        if (messageText) await ctx.telegram.sendMessage(targetTelegramId, `💬 ${t(targetLanguage, 'support_reply_prefix')}\n\n${escapeHtml(messageText)}`, { parse_mode: 'HTML' });
      }
      ctx.session.awaitingInput = null;
      await ctx.reply(t(ctx, 'support_reply_sent'));
    } catch (error) {
      ctx.session.awaitingInput = null;
      await ctx.reply(t(ctx, 'support_reply_failed'));
    }
    return true;
  }

  const user = ctx.state.dbUser;
  const messageText = ctx.message?.text?.trim() || ctx.message?.caption?.trim() || '';
  if (!ctx.message || (!messageText && !ctx.message.photo && !ctx.message.document && !ctx.message.video && !ctx.message.voice && !ctx.message.audio && !ctx.message.sticker && !ctx.message.animation && !ctx.message.video_note)) {
    await ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'لطفاً متن یا یک فایل قابل ارسال بفرستید.' : 'Please send text or a supported attachment.');
    return true;
  }

  const language = user?.languageCode === 'fa' ? 'fa' : 'en';
  const userName = [ctx.from?.first_name, ctx.from?.last_name].filter(Boolean).join(' ') || 'Unknown';
  const userTag = ctx.from?.username ? `@${ctx.from.username}` : 'No username';
  const details = [
    `📩 <b>${escapeHtml(t(language, 'support_request_from'))}</b>`,
    `👤 ${escapeHtml(userName)} (${escapeHtml(userTag)})`,
    `🆔 <code>${escapeHtml(String(ctx.from.id))}</code>`,
    `🌐 ${escapeHtml(language)}`,
  ];
  if (ctx.message.text) details.push('', escapeHtml(messageText));

  try {
    await ctx.telegram.sendMessage(env.telegram.mainOwnerId, details.join('\n'), {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([[
        Markup.button.callback(`${t('en', 'support_reply_button')} · ${String(ctx.from.id)}`, `${SUPPORT_REPLY_PREFIX}${ctx.from.id}:${language}`),
      ]]),
    });
    if (!ctx.message.text) {
      await ctx.telegram.copyMessage(env.telegram.mainOwnerId, ctx.chat.id, ctx.message.message_id);
    }
    ctx.session.awaitingInput = null;
    await ctx.reply(t(ctx, 'support_sent'));
  } catch (error) {
    await ctx.reply(t(ctx, 'support_send_failed'));
  }
  return true;
}

module.exports = { registerSupportHandlers, handleSupportMessage };
