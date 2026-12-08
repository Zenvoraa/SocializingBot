'use strict';

const { Markup } = require('telegraf');
const giftsService = require('../../modules/gifts/gifts.service');
const matchingService = require('../../modules/matching/matching.service');
const profilesService = require('../../modules/profiles/profiles.service');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');

function registerGiftsHandlers(bot, requireVerifiedAdult) {
  bot.action('menu:gifts', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const gifts = await giftsService.listGifts({ activeOnly: true });
    if (!gifts.length) {
      return ctx.reply('🎁 The gift store is currently empty.', backToMenuKeyboard());
    }

    const lines = gifts.map(
      (g) => `${g.emoji || '🎁'} <b>${escapeHtml(g.name)}</b> — <b>${g.coinPrice} coins</b>\n  <i>${escapeHtml(g.description || '')}</i>`
    );

    return ctx.reply(
      `🎁 <b>Virtual Gift Store</b>\n\n${lines.join('\n')}\n\nSend a gift to any of your matches:`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('💝 Send Gift to a Match', 'gift:choose_recipient')],
          [
            Markup.button.callback('📥 Received Gifts', 'gift:history:received'),
            Markup.button.callback('📤 Sent Gifts', 'gift:history:sent'),
          ],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ]),
      }
    );
  });

  bot.action('gift:choose_recipient', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const matches = await matchingService.listUserMatches(ctx.state.dbUser._id, {
      status: 'matched',
      limit: 10,
    });

    if (!matches.items.length) {
      return ctx.reply(
        '💝 You need at least one active match before sending a gift.',
        backToMenuKeyboard()
      );
    }

    const rows = [];
    for (const m of matches.items) {
      const otherId = m.users.find((id) => String(id) !== String(ctx.state.dbUser._id));
      let label = 'Match';
      try {
        const pub = await profilesService.getPublicProfile(ctx.state.dbUser._id, otherId);
        label = `${pub.displayName}, ${pub.age}`;
      } catch {
        // Fallback label
      }
      rows.push([Markup.button.callback(`🎁 ${label}`, `gift:pick_for:${otherId}`)]);
    }
    rows.push([Markup.button.callback('🏠 Main Menu', 'menu:home')]);

    return ctx.reply('Choose a match to send a gift to:', Markup.inlineKeyboard(rows));
  });

  bot.action(/^gift:pick_for:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const recipientId = ctx.match[1];
    const gifts = await giftsService.listGifts({ activeOnly: true });

    const rows = gifts.map((g) => [
      Markup.button.callback(
        `${g.emoji || '🎁'} ${g.name} (${g.coinPrice} coins)`,
        `gift:send:${recipientId}:${g._id}`
      ),
    ]);
    rows.push([Markup.button.callback('🏠 Main Menu', 'menu:home')]);

    return ctx.reply('Select a virtual gift to send:', Markup.inlineKeyboard(rows));
  });

  bot.action(/^gift:send:([a-f0-9]{24}):([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const [, recipientId, giftId] = ctx.match;
    const res = await giftsService.sendGift({
      senderId: ctx.state.dbUser._id,
      recipientId,
      giftId,
      idempotencyKey: `tg_gift_${ctx.from.id}_${recipientId}_${giftId}_${Math.floor(Date.now() / 5000)}`,
    });

    return ctx.reply(
      `🎁 Gift sent! Remaining coin balance: <b>${res.wallet.coinBalance}</b>.`,
      { parse_mode: 'HTML', ...backToMenuKeyboard() }
    );
  });

  bot.action(/^gift:history:(received|sent)$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const direction = ctx.match[1];
    const history = await giftsService.listUserGiftHistory(ctx.state.dbUser._id, {
      direction,
      limit: 10,
    });

    if (!history.items.length) {
      return ctx.reply(`🎁 No ${direction} gifts yet.`, backToMenuKeyboard());
    }

    const lines = history.items.map((item) => {
      const date = new Date(item.createdAt).toISOString().slice(0, 10);
      const giftName = item.giftId?.name || 'Gift';
      const emoji = item.giftId?.emoji || '🎁';
      return `• <code>${date}</code> | ${emoji} <b>${escapeHtml(giftName)}</b> (${item.coinPrice} coins)`;
    });

    return ctx.reply(`🎁 <b>${direction === 'sent' ? 'Sent' : 'Received'} Gifts</b>\n\n${lines.join('\n')}`, {
      parse_mode: 'HTML',
      ...backToMenuKeyboard(),
    });
  });
}

module.exports = {
  registerGiftsHandlers,
};
