'use strict';

const { Markup } = require('telegraf');
const { REPORT_REASON } = require('../../config/constants');
const usersService = require('../../modules/users/users.service');
const notificationsService = require('../../modules/notifications/notifications.service');
const moderationService = require('../../modules/moderation/moderation.service');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');
const { t } = require('../../i18n/translations');

function buildSettingsKeyboard(user) {
  const p = user.privacySettings || {};
  const n = user.notificationSettings || {};
  return Markup.inlineKeyboard([
    [
      Markup.button.callback(
        `${t(user.languageCode, 'online_status')}: ${p.hideOnlineStatus ? t(user.languageCode, 'hidden') : t(user.languageCode, 'visible')}`,
        'set:priv:hideOnlineStatus'
      ),
      Markup.button.callback(
        `${t(user.languageCode, 'show_city')}: ${p.showCity !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:priv:showCity'
      ),
    ],
    [
      Markup.button.callback(
        `${t(user.languageCode, 'direct_messages')}: ${p.allowDirectMessages !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:priv:allowDirectMessages'
      ),
      Markup.button.callback(
        `${t(user.languageCode, 'allow_gifts')}: ${p.allowGifts !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:priv:allowGifts'
      ),
    ],
    [
      Markup.button.callback(
        `${t(user.languageCode, 'match_alerts')}: ${n.matches !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:notif:matches'
      ),
      Markup.button.callback(
        `${t(user.languageCode, 'message_alerts')}: ${n.messages !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:notif:messages'
      ),
    ],
    [
      Markup.button.callback(
        `${t(user.languageCode, 'gift_alerts')}: ${n.gifts !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:notif:gifts'
      ),
      Markup.button.callback(
        `${t(user.languageCode, 'promo_alerts')}: ${n.promotions !== false ? t(user.languageCode, 'on') : t(user.languageCode, 'off')}`,
        'set:notif:promotions'
      ),
    ],
    [Markup.button.callback(t(user.languageCode, 'language'), 'set:language')],
    [Markup.button.callback(t(user.languageCode, 'delete_account'), 'prof:delete_confirm')],
    [Markup.button.callback('🏠 Main Menu', 'menu:home')],
  ]);
}

function registerSettingsAndModerationHandlers(bot) {
  bot.action('menu:notifications', async (ctx) => {
    await safeAnswerCb(ctx);
    const data = await notificationsService.listUserNotifications(ctx.state.dbUser._id, {
      limit: 10,
    });
    if (!data.items.length) {
      return ctx.reply('🔔 You have no notifications yet.', backToMenuKeyboard());
    }

    const lines = data.items.map((n) => {
      const mark = n.isRead ? '' : '🔵 ';
      const date = new Date(n.createdAt).toISOString().slice(0, 10);
      return `${mark}<b>${escapeHtml(n.title)}</b> (${date})\n  ${escapeHtml(n.body)}`;
    });

    return ctx.reply(`🔔 <b>Notifications</b> (Unread: ${data.unreadCount})\n\n${lines.join('\n\n')}`, {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [Markup.button.callback('✅ Mark All as Read', 'notif:mark_read')],
        [Markup.button.callback('🏠 Main Menu', 'menu:home')],
      ]),
    });
  });

  bot.action('notif:mark_read', async (ctx) => {
    await safeAnswerCb(ctx, 'All marked read');
    await notificationsService.markAsRead(ctx.state.dbUser._id);
    return ctx.reply('✅ All notifications marked as read.', backToMenuKeyboard());
  });

  bot.action('set:language', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(t(ctx, 'choose_language'), {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([[Markup.button.callback('🇮🇷 فارسی', 'lang:fa'), Markup.button.callback('🇬🇧 English', 'lang:en')]]),
    });
  });

  bot.action('menu:settings', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(
      '⚙️ <b>Privacy, Notification & Account Settings</b>\n\nTap any toggle below to update:',
      {
        parse_mode: 'HTML',
        ...buildSettingsKeyboard(ctx.state.dbUser),
      }
    );
  });

  bot.action(
    /^set:priv:(hideOnlineStatus|showCity|allowDirectMessages|allowGifts)$/,
    async (ctx) => {
      await safeAnswerCb(ctx, 'Updated');
      const key = ctx.match[1];
      const current = ctx.state.dbUser.privacySettings?.[key];
      const defaultVal = key === 'hideOnlineStatus' ? false : true;
      const nextVal = !(current ?? defaultVal);
      const updated = await usersService.updatePrivacySettings(ctx.state.dbUser._id, {
        [key]: nextVal,
      });
      ctx.state.dbUser.privacySettings = updated;
      return ctx.reply('⚙️ Privacy setting updated.', buildSettingsKeyboard(ctx.state.dbUser));
    }
  );

  bot.action(/^set:notif:(matches|messages|gifts|promotions|system)$/, async (ctx) => {
    await safeAnswerCb(ctx, 'Updated');
    const key = ctx.match[1];
    const current = ctx.state.dbUser.notificationSettings?.[key] ?? true;
    const updated = await usersService.updateNotificationSettings(ctx.state.dbUser._id, {
      [key]: !current,
    });
    ctx.state.dbUser.notificationSettings = updated;
    return ctx.reply(
      '🔔 Notification preference updated.',
      buildSettingsKeyboard(ctx.state.dbUser)
    );
  });

  bot.action('menu:help', async (ctx) => {
    await safeAnswerCb(ctx);
    return ctx.reply(
      '❓ <b>Help & Support</b>\n\n' +
        '• <b>18+ Safety:</b> Only verified adults may access matchmaking and chat.\n' +
        '• <b>Payments:</b> Manual bank transfers require admin verification before crediting coins.\n' +
        '• <b>Privacy:</b> Your Telegram username and phone number are never shown to matches.\n' +
        '• <b>Moderation:</b> Use Block/Report buttons inside profiles, random chat, or conversations at any time.\n\n' +
        'Use /menu to return to the main menu anytime.',
      { parse_mode: 'HTML', ...backToMenuKeyboard() }
    );
  });

  // Report wizard
  bot.action(/^mod:report:([a-f0-9]{24}):(profile|message|random_chat|other)$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    const [, reportedUserId, contextType] = ctx.match;
    ctx.session.reportDraft = { reportedUserId, contextType };

    return ctx.reply('⚠️ <b>Report User</b>\n\nSelect the reason for your report:', {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback('Spam', `mod:reason:${REPORT_REASON.SPAM}`),
          Markup.button.callback('Harassment', `mod:reason:${REPORT_REASON.HARASSMENT}`),
        ],
        [
          Markup.button.callback('Inappropriate', `mod:reason:${REPORT_REASON.INAPPROPRIATE_CONTENT}`),
          Markup.button.callback('Scam / Fraud', `mod:reason:${REPORT_REASON.SCAM_OR_FRAUD}`),
        ],
        [
          Markup.button.callback('Fake Profile', `mod:reason:${REPORT_REASON.FAKE_PROFILE}`),
          Markup.button.callback('Underage Risk', `mod:reason:${REPORT_REASON.UNDERAGE_SUSPICION}`),
        ],
        [Markup.button.callback('🏠 Cancel', 'menu:home')],
      ]),
    });
  });

  bot.action(/^mod:reason:([a-z_]+)$/, async (ctx) => {
    await safeAnswerCb(ctx);
    if (!ctx.session.reportDraft?.reportedUserId) {
      return ctx.reply('Report session expired.', backToMenuKeyboard());
    }
    ctx.session.reportDraft.reason = ctx.match[1];
    ctx.session.awaitingInput = 'mod:report_desc';
    return ctx.reply(
      '📝 Briefly describe what happened (or send <code>skip</code> to submit immediately):',
      { parse_mode: 'HTML' }
    );
  });
}

async function handleReportDescriptionText(ctx) {
  if (ctx.session.awaitingInput !== 'mod:report_desc' || !ctx.session.reportDraft) {
    return false;
  }

  const text = ctx.message?.text?.trim() || '';
  const description = text.toLowerCase() === 'skip' ? '' : text;

  await moderationService.createReport({
    reporterId: ctx.state.dbUser._id,
    reportedUserId: ctx.session.reportDraft.reportedUserId,
    reason: ctx.session.reportDraft.reason,
    description,
    contextType: ctx.session.reportDraft.contextType,
  });

  ctx.session.reportDraft = null;
  ctx.session.awaitingInput = null;
  await ctx.reply(
    '✅ Thank you. Your report has been submitted to our moderation team.',
    backToMenuKeyboard()
  );
  return true;
}

module.exports = {
  registerSettingsAndModerationHandlers,
  handleReportDescriptionText,
};
