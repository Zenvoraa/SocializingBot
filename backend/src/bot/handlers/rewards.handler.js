'use strict';

const { Markup } = require('telegraf');
const { env } = require('../../config/env');
const referralsService = require('../../modules/referrals/referrals.service');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');

function registerRewardsHandlers(bot) {
  bot.action('menu:referrals', async (ctx) => {
    await safeAnswerCb(ctx);
    const [stats, config] = await Promise.all([
      referralsService.getUserReferralStats(ctx.state.dbUser._id),
      referralsService.getRewardConfig(),
    ]);

    const botUsername = env.telegram.botUsername || ctx.botInfo?.username || 'nexora_bot';
    const link = `https://t.me/${botUsername}?start=${stats.referralCode}`;

    const historyLines = stats.referrals.slice(0, 5).map((r) => {
      const date = new Date(r.createdAt).toISOString().slice(0, 10);
      return `• <code>${date}</code> — Status: <b>${escapeHtml(r.status)}</b> (+${r.rewardCoins} coins)`;
    });

    const text =
      '🤝 <b>Referral Program</b>\n\n' +
      `🔗 Your Personal Link:\n<code>${escapeHtml(link)}</code>\n\n` +
      `🎁 Reward: <b>${config.referrerBonusCoins} coins</b> for you + <b>${config.referredBonusCoins} coins</b> for each verified friend!\n` +
      `👥 Total Invited: <b>${stats.totalReferred}</b>\n` +
      `✅ Qualified & Rewarded: <b>${stats.rewardedCount}</b>\n` +
      `🪙 Total Referral Coins Earned: <b>${stats.totalReferralCoins}</b>` +
      (historyLines.length ? `\n\n<b>Recent Referrals:</b>\n${historyLines.join('\n')}` : '');

    return ctx.reply(text, {
      parse_mode: 'HTML',
      ...backToMenuKeyboard(),
    });
  });

  bot.action('menu:daily_reward', async (ctx) => {
    await safeAnswerCb(ctx);
    try {
      const res = await referralsService.claimDailyReward(ctx.state.dbUser._id);
      return ctx.reply(
        `🎉 <b>Daily Reward Claimed!</b>\n\n+${res.claim.coinsAwarded} coins added to your wallet.\n🪙 New Balance: <b>${res.wallet.coinBalance}</b>`,
        { parse_mode: 'HTML', ...backToMenuKeyboard() }
      );
    } catch (err) {
      return ctx.reply(`⏳ ${escapeHtml(err.message)}`, {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([[Markup.button.callback('🏠 Main Menu', 'menu:home')]]),
      });
    }
  });
}

module.exports = {
  registerRewardsHandlers,
};
