'use strict';

const { Markup } = require('telegraf');
const profilesService = require('../../modules/profiles/profiles.service');
const matchingService = require('../../modules/matching/matching.service');
const coinsService = require('../../modules/coins/coins.service');
const moderationService = require('../../modules/moderation/moderation.service');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb, safeSendPhotoOrText } = require('../utils/safeReply');

async function showNextDiscoveryProfile(ctx) {
  const ranked = await matchingService.getSmartMatches(ctx.state.dbUser._id, { limit: 1 });
  let candidate = ranked[0]?.profile || null;
  let score = ranked[0]?.matchScore ?? null;

  if (!candidate) {
    const discovery = await profilesService.discoverProfiles(ctx.state.dbUser._id, { limit: 1 });
    candidate = discovery.items[0] || null;
  }

  if (!candidate) {
    return ctx.reply(
      '🔍 No new compatible profiles right now. Check back soon or try Random Chat!',
      Markup.inlineKeyboard([
        [Markup.button.callback('🎲 Try Random Chat', 'menu:random_chat')],
        [Markup.button.callback('🏠 Main Menu', 'menu:home')],
      ])
    );
  }

  // Record view so the same profile is not repeatedly recommended
  await matchingService
    .interactWithProfile({
      actorId: ctx.state.dbUser._id,
      targetId: candidate.userId,
      action: 'view',
    })
    .catch(() => {});

  let specialCost = 3;
  try {
    const pricing = await coinsService.getActionCost('special_intro_request');
    specialCost = pricing.coinCost;
  } catch {
    // Use default fallback label only if pricing record missing
  }

  const vipBadge = candidate.isVip ? ' 👑 VIP' : '';
  const cityLine = candidate.city ? `📍 ${escapeHtml(candidate.city)}\n` : '';
  const scoreLine = score !== null ? `✨ Compatibility Score: ${score}\n` : '';
  const caption =
    `<b>${escapeHtml(candidate.displayName)}</b>, ${candidate.age}${vipBadge}\n` +
    cityLine +
    scoreLine +
    `\n📝 ${escapeHtml(candidate.bio || 'No bio provided')}\n` +
    `🎯 ${escapeHtml((candidate.interests || []).join(', ') || 'No interests listed')}`;

  const buttons = Markup.inlineKeyboard([
    [
      Markup.button.callback('❤️ Like', `disc:act:like:${candidate.userId}`),
      Markup.button.callback('⏭️ Skip', `disc:act:pass:${candidate.userId}`),
    ],
    [
      Markup.button.callback(
        `✨ Special Intro (${specialCost} coins)`,
        `disc:act:special_request:${candidate.userId}`
      ),
    ],
    [
      Markup.button.callback('🚫 Block', `mod:block:${candidate.userId}`),
      Markup.button.callback('⚠️ Report', `mod:report:${candidate.userId}:profile`),
    ],
    [Markup.button.callback('🏠 Main Menu', 'menu:home')],
  ]);

  const photoId = candidate.photos?.[0]?.fileId || null;
  return safeSendPhotoOrText(ctx, photoId, caption, buttons);
}

function registerDiscoveryHandlers(bot, requireVerifiedAdult) {
  bot.action('menu:discover', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    return showNextDiscoveryProfile(ctx);
  });

  bot.action(/^disc:act:(like|pass|special_request):([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const [, action, targetId] = ctx.match;

    const result = await matchingService.interactWithProfile({
      actorId: ctx.state.dbUser._id,
      targetId,
      action,
    });

    if (result.matched) {
      await ctx.reply(
        '💘 <b>It’s a Match!</b> You can now message each other privately.',
        {
          parse_mode: 'HTML',
          ...Markup.inlineKeyboard([
            [Markup.button.callback('💬 Open Chat', `msg:open:${result.conversation._id}`)],
            [Markup.button.callback('🔍 Keep Discovering', 'menu:discover')],
          ]),
        }
      );
      return;
    }

    if (action === 'special_request') {
      await ctx.reply('✨ Special introduction request sent!');
    }

    return showNextDiscoveryProfile(ctx);
  });

  bot.action('menu:matches', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const data = await matchingService.listUserMatches(ctx.state.dbUser._id, { limit: 10 });
    if (!data.items.length) {
      return ctx.reply('💘 You have no matches yet. Start discovering profiles!', {
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🔍 Discover People', 'menu:discover')],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ]),
      });
    }

    const rows = [];
    for (const match of data.items) {
      const otherId = match.users.find((u) => String(u) !== String(ctx.state.dbUser._id));
      let label = `Match (${match.status})`;
      try {
        const pub = await profilesService.getPublicProfile(ctx.state.dbUser._id, otherId);
        label = `${pub.displayName}, ${pub.age} (${match.status})`;
      } catch {
        // Fallback label if profile paused
      }
      if (match.status === 'pending' && String(match.initiatedBy) !== String(ctx.state.dbUser._id)) {
        rows.push([
          Markup.button.callback(`✅ Accept ${label}`, `match:resp:${match._id}:1`),
          Markup.button.callback('❌ Decline', `match:resp:${match._id}:0`),
        ]);
      } else if (match.status === 'matched') {
        rows.push([Markup.button.callback(`💬 ${label}`, `msg:with:${otherId}`)]);
      }
    }
    rows.push([Markup.button.callback('🏠 Main Menu', 'menu:home')]);

    return ctx.reply('💘 <b>Your Matches & Requests</b>:', {
      parse_mode: 'HTML',
      ...Markup.inlineKeyboard(rows),
    });
  });

  bot.action(/^match:resp:([a-f0-9]{24}):(0|1)$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const [, matchId, flag] = ctx.match;
    const accept = flag === '1';
    const res = await matchingService.respondToMatch({
      matchId,
      userId: ctx.state.dbUser._id,
      accept,
    });

    if (accept && res.conversation) {
      return ctx.reply(
        '💘 Match accepted! Conversation started.',
        Markup.inlineKeyboard([
          [Markup.button.callback('💬 Send Message', `msg:open:${res.conversation._id}`)],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ])
      );
    }
    return ctx.reply('Match request declined.', backToMenuKeyboard());
  });

  bot.action(/^mod:block:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx, 'User blocked');
    await moderationService.blockUser({
      blockerId: ctx.state.dbUser._id,
      blockedId: ctx.match[1],
      reason: 'Blocked via Telegram bot',
    });
    return ctx.reply('🚫 User has been blocked.', backToMenuKeyboard());
  });
}

module.exports = {
  showNextDiscoveryProfile,
  registerDiscoveryHandlers,
};
