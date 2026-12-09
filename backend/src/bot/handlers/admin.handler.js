'use strict';

const { Markup } = require('telegraf');
const { env } = require('../../config/env');
const { ADMIN_ROLES } = require('../../config/constants');
const { AdminUser } = require('../../modules/users');
const adminAuthService = require('../../modules/admin/adminAuth.service');
const { t } = require('../../i18n/translations');
const { safeAnswerCb } = require('../utils/safeReply');

async function getAdminForTelegram(telegramId) {
  const cleanId = String(telegramId || '').trim();
  if (cleanId === String(env.telegram.mainOwnerId)) {
    return AdminUser.findOne({ telegramId: cleanId, isActive: true }) || null;
  }
  return AdminUser.findOne({ telegramId: cleanId, isActive: true, role: ADMIN_ROLES.ADMIN }).lean();
}

async function isTelegramAdmin(telegramId) {
  if (String(telegramId) === String(env.telegram.mainOwnerId)) {
    const owner = await AdminUser.findOne({ telegramId: String(env.telegram.mainOwnerId), isActive: true }).lean();
    if (owner) return true;
  }
  return Boolean(await AdminUser.findOne({ telegramId: String(telegramId), isActive: true }).lean());
}

async function showAdminMenu(ctx) {
  const telegramId = String(ctx.from.id);
  const owner = telegramId === String(env.telegram.mainOwnerId);
  const lang = ctx.state.dbUser?.languageCode || 'en';

  if (!await isTelegramAdmin(telegramId)) {
    return ctx.reply(lang === 'fa' ? '⛔ شما دسترسی ادمین ندارید.' : '⛔ You do not have administrator access.');
  }

  const rows = [
    [Markup.button.callback(lang === 'fa' ? '👥 مدیریت کاربران' : '👥 User Management', 'admin:users')],
    [Markup.button.callback(lang === 'fa' ? '⚠️ گزارش‌ها و نظارت' : '⚠️ Reports & Moderation', 'admin:moderation')],
    [Markup.button.callback(t(lang, 'channels'), 'admin:channels')],
  ];

  if (owner) {
    rows.unshift(
      [Markup.button.callback(lang === 'fa' ? '➕ افزودن ادمین جدید' : '➕ Add New Admin', 'admin:add')],
      [Markup.button.callback(lang === 'fa' ? '🗑️ مدیریت ادمین‌ها' : '🗑️ Admin Management', 'admin:list')]
    );
  }

  rows.push([Markup.button.callback(t(lang, 'main_menu'), 'menu:home')]);
  return ctx.reply(lang === 'fa' ? '🛡️ <b>مدیریت ادمین‌ها</b>' : '🛡️ <b>Admin Panel</b>', {
    parse_mode: 'HTML',
    ...Markup.inlineKeyboard(rows),
  });
}

function registerAdminHandlers(bot) {
  bot.command('admin', showAdminMenu);

  bot.action('admin:add', async (ctx) => {
    await safeAnswerCb(ctx);
    if (String(ctx.from.id) !== String(env.telegram.mainOwnerId)) {
      return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '⛔ فقط مالک اصلی می‌تواند ادمین اضافه کند.' : '⛔ Only the Main Owner can add administrators.');
    }
    ctx.session.awaitingInput = 'admin:add_telegram_id';
    return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'شناسه عددی تلگرام ادمین جدید را وارد کنید:' : 'Enter the new administrator numeric Telegram ID:');
  });

  bot.action('admin:list', async (ctx) => {
    await safeAnswerCb(ctx);
    if (String(ctx.from.id) !== String(env.telegram.mainOwnerId)) {
      return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '⛔ فقط مالک اصلی به مدیریت ادمین‌ها دسترسی دارد.' : '⛔ Only the Main Owner can manage administrators.');
    }

    const admins = await AdminUser.find({ isActive: true, isMainOwner: false }).sort({ createdAt: -1 }).lean();
    if (!admins.length) {
      return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'ادمین اضافه‌ای وجود ندارد.' : 'No additional administrators exist.');
    }

    const rows = admins.map((admin) => [Markup.button.callback(
      `${admin.telegramUsername ? '@' + admin.telegramUsername : admin.telegramId} — ${admin.telegramId}`,
      `admin:remove_confirm:${String(admin._id)}`
    )]);
    return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '🗑️ ادمین مورد نظر برای حذف را انتخاب کنید:' : '🗑️ Select an administrator to remove:', Markup.inlineKeyboard(rows));
  });

  bot.action(/^admin:remove_confirm:([a-f0-9]{24})$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    if (String(ctx.from.id) !== String(env.telegram.mainOwnerId)) {
      return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '⛔ فقط مالک اصلی مجاز است.' : '⛔ Only the Main Owner is authorized.');
    }
    const adminId = ctx.match[1];
    const admin = await AdminUser.findById(adminId).lean();
    if (!admin || admin.isMainOwner) return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'ادمین پیدا نشد.' : 'Administrator not found.');

    return ctx.reply(
      ctx.state.dbUser?.languageCode === 'fa' ? 'آیا مطمئن هستید؟ دسترسی ادمین لغو خواهد شد.' : 'Are you sure? Administrator access will be revoked.',
      Markup.inlineKeyboard([
        [Markup.button.callback(ctx.state.dbUser?.languageCode === 'fa' ? '✅ تأیید حذف' : '✅ Confirm Removal', `admin:remove:${adminId}`)],
        [Markup.button.callback(t(ctx.state.dbUser?.languageCode || 'en', 'main_menu'), 'admin:list')],
      ])
    );
  });

  bot.action(/^admin:remove:([a-f0-9]{24})$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    if (String(ctx.from.id) !== String(env.telegram.mainOwnerId)) return undefined;
    const owner = await AdminUser.findOne({ telegramId: String(env.telegram.mainOwnerId), isActive: true }).lean();
    await adminAuthService.removeTelegramAdmin({ adminId: ctx.match[1], createdBy: owner?._id });
    const fa = ctx.state.dbUser?.languageCode === 'fa';
    return ctx.reply(fa ? '✅ دسترسی ادمین لغو شد.' : '✅ Admin access revoked.');
  });

  bot.action('admin:users', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'مدیریت کاربران از منوی اصلی سایت در دسترس است.' : 'User management is available in the main website admin panel.');
  });

  bot.action('admin:moderation', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? 'گزارش‌ها و نظارت از منوی اصلی سایت در دسترس است.' : 'Reports and moderation are available in the main website admin panel.');
  });
}

async function handleAdminTextInput(ctx) {
  if (ctx.session.awaitingInput !== 'admin:add_telegram_id') return false;
  ctx.session.awaitingInput = null;
  if (String(ctx.from.id) !== String(env.telegram.mainOwnerId)) return true;

  try {
    const owner = await AdminUser.findOne({ telegramId: String(env.telegram.mainOwnerId), isActive: true }).lean();
    await adminAuthService.addTelegramAdmin({ telegramId: ctx.message.text.trim(), createdBy: owner ? owner._id : null });
    await ctx.reply(ctx.state.dbUser?.languageCode === 'fa' ? '✅ ادمین با موفقیت اضافه شد.' : '✅ Admin Added Successfully');
  } catch (err) {
    await ctx.reply(`⚠️ ${err.message}`);
  }
  return true;
}

module.exports = { registerAdminHandlers, handleAdminTextInput, isTelegramAdmin, showAdminMenu };
