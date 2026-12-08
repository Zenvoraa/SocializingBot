'use strict';

const { Markup } = require('telegraf');
const subscriptionsService = require('../../modules/subscriptions/subscriptions.service');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');

function registerVipHandlers(bot) {
  bot.action('menu:vip', async (ctx) => {
    await safeAnswerCb(ctx);
    const [plans, history] = await Promise.all([
      subscriptionsService.listPlans({ activeOnly: true }),
      subscriptionsService.getUserSubscriptions(ctx.state.dbUser._id),
    ]);

    const active = history.find((s) => s.status === 'active' && new Date(s.expiresAt) > new Date());
    const statusLine = active
      ? `👑 Current Status: <b>ACTIVE</b> (expires <code>${new Date(active.expiresAt).toISOString().slice(0, 10)}</code>)`
      : '👑 Current Status: <b>Standard Member</b>';

    const planLines = plans.map(
      (p) =>
        `• <b>${escapeHtml(p.name)}</b> (${p.durationDays} days): <b>${p.priceCoins} coins</b>` +
        (p.priceFiat > 0 ? ` or ${p.priceFiat} USD` : '') +
        `\n  <i>${escapeHtml(p.description || '')}</i>`
    );

    const buttons = plans.map((p) => [
      Markup.button.callback(`👑 Subscribe ${p.name} (${p.priceCoins} coins)`, `vip:sub:${p._id}:coins`),
    ]);
    buttons.push([Markup.button.callback('📜 Subscription History', 'vip:history')]);
    buttons.push([Markup.button.callback('🏠 Main Menu', 'menu:home')]);

    return ctx.reply(
      `👑 <b>VIP Membership</b>\n\n${statusLine}\n\n<b>Available Plans:</b>\n${planLines.join('\n')}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard(buttons),
      }
    );
  });

  bot.action(/^vip:sub:([a-f0-9]{24}):(coins|fiat)$/i, async (ctx) => {
    await safeAnswerCb(ctx);
    const [, planId, method] = ctx.match;
    const result = await subscriptionsService.subscribe({
      userId: ctx.state.dbUser._id,
      planId,
      paymentMethod: method,
      idempotencyKey: `tg_vip_${ctx.from.id}_${planId}_${Math.floor(Date.now() / 5000)}`,
    });

    return ctx.reply(
      `👑 <b>VIP Membership Activated!</b>\nExpires: <code>${new Date(result.subscription.expiresAt).toISOString().slice(0, 10)}</code>`,
      { parse_mode: 'HTML', ...backToMenuKeyboard() }
    );
  });

  bot.action('vip:history', async (ctx) => {
    await safeAnswerCb(ctx);
    const history = await subscriptionsService.getUserSubscriptions(ctx.state.dbUser._id);
    if (!history.length) {
      return ctx.reply('📜 You have no subscription history yet.', backToMenuKeyboard());
    }

    const lines = history.map((s) => {
      const exp = new Date(s.expiresAt).toISOString().slice(0, 10);
      return `• <b>${escapeHtml(s.planId?.name || 'VIP')}</b> — <b>${escapeHtml(s.status)}</b> (until ${exp})`;
    });

    return ctx.reply(`📜 <b>Subscription History</b>\n\n${lines.join('\n')}`, {
      parse_mode: 'HTML',
      ...backToMenuKeyboard(),
    });
  });
}

module.exports = {
  registerVipHandlers,
};
