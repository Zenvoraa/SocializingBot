'use strict';

const { Telegraf, Markup } = require('telegraf');
const { env } = require('../config/env');
const { logger } = require('../config/logger');
const { getRedisClient } = require('../config/redis');
const usersService = require('../modules/users/users.service');
const channelMembershipService = require('../modules/bot/channelMembership.service');
const notificationsService = require('../modules/notifications/notifications.service');
const { createBotSessionMiddleware } = require('./sessionStore');
const {
  showMainMenu,
  promptNextRegistrationStep,
  registerRegistrationHandlers,
  handleRegistrationTextOrMedia,
} = require('./handlers/registration.handler');
const {
  showOwnProfile,
  registerProfileHandlers,
  handleProfileTextOrMedia,
} = require('./handlers/profile.handler');
const {
  showNextDiscoveryProfile,
  registerDiscoveryHandlers,
} = require('./handlers/discovery.handler');
const {
  initiateRandomChat,
  registerRandomChatHandlers,
  handleActiveRandomChatRelay,
} = require('./handlers/randomChat.handler');
const {
  registerMessagingHandlers,
  handlePrivateMessageReply,
} = require('./handlers/messaging.handler');
const {
  showWalletMenu,
  registerWalletHandlers,
  handleWalletTextOrMedia,
} = require('./handlers/wallet.handler');
const { registerVipHandlers } = require('./handlers/vip.handler');
const { registerGiftsHandlers } = require('./handlers/gifts.handler');
const { registerRewardsHandlers } = require('./handlers/rewards.handler');
const {
  registerSettingsAndModerationHandlers,
  handleReportDescriptionText,
} = require('./handlers/settings.handler');
const { escapeHtml, safeAnswerCb } = require('./utils/safeReply');
const { registerAdminHandlers, handleAdminTextInput, showAdminMenu, isTelegramAdmin } = require('./handlers/admin.handler');
const { translateBotText, localizeTelegramMarkup } = require('../i18n/translations');
const { registerChannelMembershipHandlers } = require('./handlers/channelMembership.handler');
const { registerSupportHandlers, handleSupportMessage } = require('./handlers/support.handler');

function createRequireVerifiedAdult() {
  return async function requireVerifiedAdult(ctx, next) {
    try {
      await usersService.assertDatingEligible(ctx.state.dbUser._id);
      return next();
    } catch (err) {
      await safeAnswerCb(ctx);
      await ctx.reply(`🔒 ${escapeHtml(err.message)}`, { parse_mode: 'HTML' });
      if (!ctx.state.dbUser.isEligibleForDating()) {
        await promptNextRegistrationStep(ctx);
      }
      return undefined;
    }
  };
}

function registerBotHandlers(bot, options = {}) {
  const redisClient = options.redis || getRedisClient();
  const recentUpdates = new Set();

  // Duplicate Telegram update_id guard & per-user anti-spam rate throttle
  bot.use(async (ctx, next) => {
    const updateId = ctx.update?.update_id;
    if (updateId !== undefined) {
      if (redisClient && redisClient.status === 'ready') {
        const dedupOk = await redisClient
          .set(`tg:upd:${updateId}`, '1', 'EX', 300, 'NX')
          .catch(() => 'OK');
        if (!dedupOk) return undefined;
      } else {
        if (recentUpdates.has(updateId)) return undefined;
        recentUpdates.add(updateId);
        if (recentUpdates.size > 2000) {
          recentUpdates.clear();
        }
      }
    }

    if (ctx.from?.id && redisClient && redisClient.status === 'ready' && typeof redisClient.incr === 'function') {
      try {
        const rlKey = `tg:rl:${ctx.from.id}`;
        const hits = await redisClient.incr(rlKey);
        if (hits === 1) await redisClient.expire(rlKey, 10);
        if (hits > 30) {
          await safeAnswerCb(ctx, 'Slow down a moment', false);
          return undefined;
        }
      } catch {
        // Ignore Redis rate-limit fallback error
      }
    }

    return next();
  });

  const sessionMiddleware = options.sessionMiddleware || createBotSessionMiddleware(options.redis);
  bot.use(sessionMiddleware);

  // Sync/load DB user for every incoming update
  bot.use(async (ctx, next) => {
    if (!ctx.from?.id) return next();
    if (!ctx.state.dbUser) {
      const startPayload =
        typeof ctx.message?.text === 'string' && ctx.message.text.startsWith('/start ')
          ? ctx.message.text.slice(7).trim()
          : null;

      const { user } = await usersService.registerOrFetchTelegramUser({
        telegramId: ctx.from.id,
        username: ctx.from.username || null,
        firstName: ctx.from.first_name || null,
        lastName: ctx.from.last_name || null,
        languageCode: ctx.from.language_code || 'en',
        referralCode: startPayload,
      });
      ctx.state.dbUser = user;
    }

    const languageCode = ctx.state.dbUser?.languageCode || 'en';
    const originalReply = ctx.reply.bind(ctx);
    ctx.reply = (text, extra) => {
      const localizedText = translateBotText(languageCode, text);
      const localizedExtra = localizeTelegramMarkup(languageCode, extra);
      return originalReply(localizedText, localizedExtra);
    };
    if (typeof ctx.replyWithPhoto === 'function') {
      const originalReplyWithPhoto = ctx.replyWithPhoto.bind(ctx);
      ctx.replyWithPhoto = (photo, extra) => originalReplyWithPhoto(photo, localizeTelegramMarkup(languageCode, extra));
    }
    if (typeof ctx.answerCbQuery === 'function') {
      const originalAnswerCbQuery = ctx.answerCbQuery.bind(ctx);
      ctx.answerCbQuery = (text, extra) => originalAnswerCbQuery(text === undefined ? text : translateBotText(languageCode, text), extra);
    }
    if (typeof ctx.editMessageText === 'function') {
      const originalEditMessageText = ctx.editMessageText.bind(ctx);
      ctx.editMessageText = (text, extra) => originalEditMessageText(translateBotText(languageCode, text), localizeTelegramMarkup(languageCode, extra));
    }

    // Enforce required channel membership before processing user-facing bot features.
    const isAdmin = await isTelegramAdmin(ctx.from.id);
    if (isAdmin) return next();

    const membership = await channelMembershipService.checkMembership({
      telegram: ctx.telegram,
      telegramId: String(ctx.from.id),
    });
    if (!membership.enabled) return next();

    const sendMembershipPrompt = async (result) => {
      if (result.unavailable) {
        return ctx.reply(
          (languageCode === 'fa' ? '⚠️ در حال حاضر امکان بررسی عضویت در کانال‌ها وجود ندارد. لطفاً با مدیر ربات تماس بگیرید.' : '⚠️ Channel membership verification is temporarily unavailable. Please contact the bot administrator.')
        );
      }
      const rows = (result.missingChannels || []).map((channel) => [
        Markup.button.url(languageCode === 'fa' ? `عضویت در ${channel.title || 'کانال موردنیاز'}` : `Join ${channel.title || 'required channel'}`, channel.joinUrl),
      ]);
      rows.push([Markup.button.callback((languageCode === 'fa' ? '🔄 عضو شدم؛ بررسی کن' : '🔄 I joined — check again'), 'required_channels:check')]);
      return ctx.reply(
        (languageCode === 'fa' ? '🔒 برای استفاده از ربات، ابتدا در تمام کانال‌های زیر عضو شوید و سپس دکمه «عضو شدم؛ بررسی کن» را بزنید.' : '🔒 To use this bot, first join all required Telegram channels, then tap “I joined — check again”.'),
        Markup.inlineKeyboard(rows)
      );
    };

    if (ctx.callbackQuery?.data === 'required_channels:check') {
      if (membership.allowed) {
        await safeAnswerCb(ctx, 'Membership verified');
        await ctx.reply(languageCode === 'fa' ? '✅ عضویت شما تأیید شد. برای ادامه دستور /menu را ارسال کنید.' : '✅ Membership verified. Send /menu to continue.');
      } else {
        await safeAnswerCb(ctx, 'Membership is still required', false);
        await sendMembershipPrompt(membership);
      }
      return undefined;
    }

    if (!membership.allowed) {
      await sendMembershipPrompt(membership);
      return undefined;
    }

    return next();
  });

  const requireVerifiedAdult = createRequireVerifiedAdult();

  bot.action('menu:admin', async (ctx) => {
    await safeAnswerCb(ctx);
    return showAdminMenu(ctx);
  });

  bot.action('menu:home', async (ctx) => {
    await safeAnswerCb(ctx);
    ctx.session.awaitingInput = null;
    ctx.session.activeConversationId = null;
    return showMainMenu(ctx);
  });

  bot.command('menu', async (ctx) => {
    ctx.session.awaitingInput = null;
    ctx.session.activeConversationId = null;
    if (!ctx.state.dbUser.isEligibleForDating()) {
      return promptNextRegistrationStep(ctx);
    }
    return showMainMenu(ctx);
  });

  bot.command('profile', requireVerifiedAdult, showOwnProfile);
  bot.command('discover', requireVerifiedAdult, showNextDiscoveryProfile);
  bot.command('random', requireVerifiedAdult, (ctx) => initiateRandomChat(ctx, bot));
  bot.command('wallet', showWalletMenu);
  bot.command('help', (ctx) =>
    ctx.reply(
      'Use /menu to open the Nexora Main Menu, /discover to browse matches, /random for Random Chat, and /wallet to check your balance.'
    )
  );

  registerRegistrationHandlers(bot);
  registerProfileHandlers(bot);
  registerDiscoveryHandlers(bot, requireVerifiedAdult);
  registerRandomChatHandlers(bot, requireVerifiedAdult);
  registerMessagingHandlers(bot, requireVerifiedAdult);
  registerWalletHandlers(bot);
  registerVipHandlers(bot);
  registerGiftsHandlers(bot, requireVerifiedAdult);
  registerRewardsHandlers(bot);
  registerSettingsAndModerationHandlers(bot);
  registerAdminHandlers(bot);
  registerChannelMembershipHandlers(bot);
  registerSupportHandlers(bot);

  // Unified message router for wizard inputs, payments, reports, private chat, and random chat
  bot.on('message', async (ctx) => {
    if (await handleSupportMessage(ctx)) return;
    if (await handleAdminTextInput(ctx)) return;
    if (await handleRegistrationTextOrMedia(ctx)) return;
    if (await handleProfileTextOrMedia(ctx)) return;
    if (await handleWalletTextOrMedia(ctx)) return;
    if (await handleReportDescriptionText(ctx)) return;
    if (await handlePrivateMessageReply(ctx, bot)) return;
    if (await handleActiveRandomChatRelay(ctx, bot)) return;

    if (!ctx.state.dbUser.isEligibleForDating()) {
      return promptNextRegistrationStep(ctx);
    }
    return showMainMenu(ctx);
  });

  bot.catch(async (err, ctx) => {
    logger.error('Telegraf unhandled error', {
      updateType: ctx.updateType,
      error: err.message,
    });
    const message = err.isOperational
      ? `⚠️ ${escapeHtml(err.message)}`
      : '⚠️ Something went wrong processing your request. Please try again.';
    await ctx.reply(message, { parse_mode: 'HTML' }).catch(() => {});
  });

  return bot;
}

function createBot(options = {}) {
  if (!env.telegram.botToken || env.telegram.botToken.startsWith('replace_with_')) {
    logger.warn('Telegram bot token not configured; bot launch skipped');
    return null;
  }

  const bot = new Telegraf(env.telegram.botToken);
  registerBotHandlers(bot, options);

  notificationsService.registerNotificationTransport({
    sendTelegramMessage: async (telegramId, text) => {
      await bot.telegram.sendMessage(telegramId, text);
    },
  });

  return bot;
}

module.exports = {
  createBot,
  registerBotHandlers,
  createRequireVerifiedAdult,
};
