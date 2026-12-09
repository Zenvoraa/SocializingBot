'use strict';

const { Markup } = require('telegraf');
const { AdminUser } = require('../../modules/users');
const { adminService } = require('../../modules/admin');
const channelMembershipService = require('../../modules/bot/channelMembership.service');
const { t, getLanguage } = require('../../i18n/translations');
const { safeAnswerCb } = require('../utils/safeReply');

function isFa(ctx) {
  return getLanguage(ctx) === 'fa';
}

function message(ctx, key, vars) {
  return t(ctx, key, vars);
}

async function persistConfig(ctx, config) {
  const admin = await AdminUser.findOne({ telegramId: String(ctx.from.id), isActive: true }).lean();
  await adminService.updateSetting({
    key: channelMembershipService.SETTING_KEY,
    category: 'bot',
    description: 'Channels users must join before using bot features',
    value: config,
    adminId: admin ? admin._id : null,
  });
}

async function showChannelManagement(ctx, edit = false) {
  if (!await AdminUser.findOne({ telegramId: String(ctx.from.id), isActive: true }).lean()) {
    return ctx.reply(isFa(ctx) ? '⛔ شما دسترسی ادمین ندارید.' : '⛔ You do not have administrator access.');
  }

  const config = await channelMembershipService.getRequiredChannels();
  const fa = isFa(ctx);
  const channelList = config.channels.length
    ? config.channels.map((channel, index) => `${index + 1}. ${channel.title || channel.chatId} — ${channel.chatId}`).join('\n')
    : (fa ? 'هنوز کانالی اضافه نشده است.' : 'No channels have been added yet.');

  const text = fa
    ? `📢 <b>مدیریت عضویت اجباری کانال‌ها</b>\n\nوضعیت: <b>${config.enabled ? 'فعال' : 'غیرفعال'}</b>\n\nکانال‌های تنظیم‌شده:\n${channelList}\n\nبرای افزودن یا حذف کانال از دستورهای زیر استفاده کنید:\n<code>/channels add @channel</code>\n<code>/channels remove -1001234567890</code>\n\nربات باید در تمام کانال‌ها ادمین باشد. حداکثر ۳ کانال قابل تنظیم است.`
    : `📢 <b>Required Channel Membership</b>\n\nStatus: <b>${config.enabled ? 'ENABLED' : 'DISABLED'}</b>\n\nConfigured channels:\n${channelList}\n\nUse these commands to add or remove a channel:\n<code>/channels add @channel</code>\n<code>/channels remove -1001234567890</code>\n\nThe bot must be an administrator in every channel. You can configure up to 3 channels.`;

  const toggleLabel = config.enabled
    ? (fa ? '🔴 غیرفعال‌کردن عضویت اجباری' : '🔴 Disable required membership')
    : (fa ? '🟢 فعال‌کردن عضویت اجباری' : '🟢 Enable required membership');
  const rows = [
    [Markup.button.callback(toggleLabel, 'channels:toggle')],
    [Markup.button.callback(t(ctx, 'main_menu'), 'menu:admin')],
  ];
  const extra = { parse_mode: 'HTML', ...Markup.inlineKeyboard(rows) };
  if (edit && ctx.callbackQuery?.message) {
    return ctx.editMessageText(text, extra);
  }
  return ctx.reply(text, extra);
}

async function registerChannelMembershipHandlers(bot) {
  bot.action('admin:channels', async (ctx) => {
    await safeAnswerCb(ctx);
    return showChannelManagement(ctx);
  });

  bot.action('channels:toggle', async (ctx) => {
    await safeAnswerCb(ctx);
    if (!await AdminUser.findOne({ telegramId: String(ctx.from.id), isActive: true }).lean()) {
      return ctx.reply(isFa(ctx) ? '⛔ شما دسترسی ادمین ندارید.' : '⛔ You do not have administrator access.');
    }

    const config = await channelMembershipService.getRequiredChannels();
    if (config.enabled) {
      await persistConfig(ctx, { ...config, enabled: false });
      await ctx.reply(isFa(ctx) ? '✅ عضویت اجباری کانال‌ها غیرفعال شد.' : '✅ Required channel membership has been disabled.');
      return showChannelManagement(ctx);
    }

    if (!config.channels.length) {
      await ctx.reply(isFa(ctx)
        ? 'ابتدا حداقل یک کانال اضافه کنید: <code>/channels add @channel</code>'
        : 'Add at least one channel first: <code>/channels add @channel</code>', { parse_mode: 'HTML' });
      return showChannelManagement(ctx);
    }

    try {
      const verifiedChannels = await Promise.all(
        config.channels.map((channel) => channelMembershipService.verifyChannel(channel, ctx.telegram))
      );
      await persistConfig(ctx, { enabled: true, channels: verifiedChannels });
      await ctx.reply(isFa(ctx)
        ? '✅ عضویت اجباری فعال شد و دسترسی ادمین ربات در تمام کانال‌ها تأیید شد.'
        : '✅ Required channel membership is enabled. Bot administrator access was verified in every channel.');
      return showChannelManagement(ctx);
    } catch (error) {
      await ctx.reply((isFa(ctx) ? '❌ فعال‌سازی انجام نشد: ' : '❌ Could not enable membership: ') + error.message);
      return showChannelManagement(ctx);
    }
  });

  bot.command('channels', async (ctx) => {
    const admin = await AdminUser.findOne({ telegramId: String(ctx.from.id), isActive: true }).lean();
    if (!admin) return ctx.reply(isFa(ctx) ? '⛔ شما دسترسی ادمین ندارید.' : '⛔ You do not have administrator access.');

    const text = String(ctx.message.text || '').trim();
    const parts = text.split(/\s+/);
    const action = (parts[1] || 'list').toLowerCase();
    const config = await channelMembershipService.getRequiredChannels();
    const fa = isFa(ctx);

    if (action === 'enable') {
      if (!config.channels.length) {
        return ctx.reply(fa ? 'ابتدا حداقل یک کانال اضافه کنید: /channels add @channel' : 'Add at least one channel first: /channels add @channel');
      }
      try {
        const verifiedChannels = await Promise.all(config.channels.map((channel) => channelMembershipService.verifyChannel(channel, ctx.telegram)));
        await persistConfig(ctx, { enabled: true, channels: verifiedChannels });
        return ctx.reply(fa ? '✅ عضویت اجباری کانال‌ها فعال شد.' : '✅ Required channel membership is now enabled.');
      } catch (error) {
        return ctx.reply((fa ? '❌ فعال‌سازی انجام نشد: ' : '❌ Could not enable mandatory membership: ') + error.message);
      }
    }

    if (action === 'disable') {
      await persistConfig(ctx, { ...config, enabled: false });
      return ctx.reply(fa ? '✅ عضویت اجباری کانال‌ها غیرفعال شد.' : '✅ Required channel membership is now disabled.');
    }

    if (action === 'add') {
      const raw = text.slice(text.toLowerCase().indexOf('add') + 3).trim();
      const values = raw.split('|').map((value) => value.trim());
      const chatId = values[0];
      const joinUrl = values[1] || '';
      if (!chatId) return ctx.reply(fa ? 'قالب دستور: /channels add @channel' : 'Usage: /channels add @channel or /channels add -1001234567890 | https://t.me/+invite');
      if (config.channels.length >= 3) return ctx.reply(fa ? 'حداکثر می‌توانید ۳ کانال تنظیم کنید.' : 'You can configure up to 3 channels.');
      try {
        const channel = await channelMembershipService.verifyChannel({ chatId, joinUrl }, ctx.telegram);
        if (config.channels.some((item) => item.chatId === channel.chatId)) {
          return ctx.reply(fa ? 'این کانال قبلاً اضافه شده است.' : 'This channel is already configured.');
        }
        await persistConfig(ctx, { ...config, channels: [...config.channels, channel] });
        return ctx.reply(fa
          ? `✅ کانال «${channel.title}» اضافه شد و دسترسی ادمین ربات تأیید شد.`
          : `✅ Channel added: ${channel.title}. The bot administrator role has been verified.`);
      } catch (error) {
        return ctx.reply((fa ? '❌ افزودن کانال انجام نشد: ' : '❌ Could not add channel: ') + error.message);
      }
    }

    if (action === 'remove') {
      const chatId = parts.slice(2).join(' ').trim();
      if (!chatId) return ctx.reply(fa ? 'قالب دستور: /channels remove @channel' : 'Usage: /channels remove @channel or /channels remove -1001234567890');
      const channels = config.channels.filter((channel) => channel.chatId !== chatId);
      if (channels.length === config.channels.length) return ctx.reply(fa ? 'کانال در فهرست عضویت اجباری پیدا نشد.' : 'Channel not found in the required channel list.');
      await persistConfig(ctx, { ...config, channels, enabled: config.enabled && channels.length > 0 });
      return ctx.reply(fa ? '✅ کانال حذف شد.' : '✅ Channel removed.');
    }

    return showChannelManagement(ctx);
  });
}

module.exports = { registerChannelMembershipHandlers, showChannelManagement };
