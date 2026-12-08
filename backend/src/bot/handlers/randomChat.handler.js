'use strict';

const { Markup } = require('telegraf');
const { RANDOM_CHAT_STATUS } = require('../../config/constants');
const randomChatService = require('../../modules/random-chat/randomChat.service');
const coinsService = require('../../modules/coins/coins.service');
const moderationService = require('../../modules/moderation/moderation.service');
const { RandomChatSession } = require('../../modules/random-chat');
const { User } = require('../../modules/users');
const { backToMenuKeyboard } = require('../keyboards/mainMenu.keyboard');
const { escapeHtml, safeAnswerCb } = require('../utils/safeReply');

function randomChatControls(sessionId, partnerId) {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback('🤝 Send Connection Request', `rc:connect:${sessionId}`),
      Markup.button.callback('⏭️ Find Another', `rc:next:${sessionId}`),
    ],
    [
      Markup.button.callback('🛑 End Chat', `rc:end:${sessionId}`),
      Markup.button.callback('🚫 Block', `mod:block:${partnerId}`),
    ],
    [Markup.button.callback('⚠️ Report User', `mod:report:${partnerId}:random_chat`)],
  ]);
}

async function initiateRandomChat(ctx, bot) {
  const userId = ctx.state.dbUser._id;
  const result = await randomChatService.findAndConnectPartner(userId);

  if (!result.matched) {
    return ctx.reply(
      '⏳ <b>Searching for a compatible partner...</b>\n\nYou are in the matchmaking queue. <i>No coins are charged until a connection is established.</i>',
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('❌ Leave Queue', 'rc:leave')],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ]),
      }
    );
  }

  const session = result.session;
  const partnerUser = await User.findById(result.partnerId).lean();

  await ctx.reply(
    '🎉 <b>Connected to a Random Chat partner!</b>\n\nSend text, photos, or voice messages here to chat anonymously.',
    {
      parse_mode: 'HTML',
      ...randomChatControls(session._id, result.partnerId),
    }
  );

  if (partnerUser?.telegramId) {
    await bot.telegram
      .sendMessage(
        partnerUser.telegramId,
        '🎉 <b>Random Chat Match Found!</b>\n\nSend text, photos, or voice messages here to start chatting.',
        {
          parse_mode: 'HTML',
          ...randomChatControls(session._id, userId),
        }
      )
      .catch(() => {});
  }

  return null;
}

function registerRandomChatHandlers(bot, requireVerifiedAdult) {
  bot.action('menu:random_chat', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    let costLabel = 'configured coins';
    try {
      const pricing = await coinsService.getActionCost('random_chat_connect');
      costLabel = `${pricing.coinCost} coins`;
    } catch {
      // ignore
    }

    return ctx.reply(
      `🎲 <b>Random Chat</b>\n\nMeet someone new anonymously!\n• Connection fee: <b>${escapeHtml(costLabel)}</b> (charged ONLY after a successful match)\n• Failed or cancelled searches cost <b>0 coins</b>.`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🚀 Start Random Chat', 'rc:start')],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ]),
      }
    );
  });

  bot.action('rc:start', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    return initiateRandomChat(ctx, bot);
  });

  bot.action('rc:leave', requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx, 'Left queue');
    await randomChatService.leaveQueue(ctx.state.dbUser._id);
    return ctx.reply('You left the random chat queue. Zero coins were charged.', backToMenuKeyboard());
  });

  bot.action(/^rc:end:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const session = await randomChatService.endSession({
      sessionId: ctx.match[1],
      userId: ctx.state.dbUser._id,
    });
    const partnerId = session.participants.find((p) => String(p) !== String(ctx.state.dbUser._id));
    const partner = await User.findById(partnerId).lean();
    if (partner?.telegramId) {
      await bot.telegram
        .sendMessage(
          partner.telegramId,
          '🛑 Your random chat partner ended the conversation.',
          Markup.inlineKeyboard([
            [Markup.button.callback('🎲 Find Another Match', 'rc:start')],
            [Markup.button.callback('🏠 Main Menu', 'menu:home')],
          ])
        )
        .catch(() => {});
    }
    return ctx.reply(
      '🛑 Random chat ended.',
      Markup.inlineKeyboard([
        [Markup.button.callback('🎲 Find Another Match', 'rc:start')],
        [Markup.button.callback('🏠 Main Menu', 'menu:home')],
      ])
    );
  });

  bot.action(/^rc:next:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const session = await randomChatService.endSession({
      sessionId: ctx.match[1],
      userId: ctx.state.dbUser._id,
    });
    const partnerId = session.participants.find((p) => String(p) !== String(ctx.state.dbUser._id));
    const partner = await User.findById(partnerId).lean();
    if (partner?.telegramId) {
      await bot.telegram
        .sendMessage(partner.telegramId, '⏭️ Your partner moved on to find another match.', backToMenuKeyboard())
        .catch(() => {});
    }
    return initiateRandomChat(ctx, bot);
  });

  bot.action(/^rc:connect:([a-f0-9]{24})$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const sessionId = ctx.match[1];
    const res = await randomChatService.requestConnection({
      sessionId,
      userId: ctx.state.dbUser._id,
    });

    if (res.converted) {
      return ctx.reply(
        '💘 Both of you requested to connect! You are now matched.',
        Markup.inlineKeyboard([
          [Markup.button.callback('💬 Open Private Chat', `msg:open:${res.conversation._id}`)],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ])
      );
    }

    const partnerId = res.session.participants.find(
      (p) => String(p) !== String(ctx.state.dbUser._id)
    );
    const partner = await User.findById(partnerId).lean();
    if (partner?.telegramId) {
      await bot.telegram
        .sendMessage(
          partner.telegramId,
          '🤝 Your chat partner wants to add you as a permanent match!',
          Markup.inlineKeyboard([
            [
              Markup.button.callback('✅ Accept Connection', `rc:conn_resp:${sessionId}:1`),
              Markup.button.callback('❌ Decline', `rc:conn_resp:${sessionId}:0`),
            ],
          ])
        )
        .catch(() => {});
    }

    return ctx.reply('🤝 Connection request sent to your chat partner!');
  });

  bot.action(/^rc:conn_resp:([a-f0-9]{24}):(0|1)$/i, requireVerifiedAdult, async (ctx) => {
    await safeAnswerCb(ctx);
    const [, sessionId, flag] = ctx.match;
    const res = await randomChatService.respondConnectionRequest({
      sessionId,
      userId: ctx.state.dbUser._id,
      accept: flag === '1',
    });

    if (res.converted) {
      return ctx.reply(
        '💘 Connection accepted! You can now message each other in Private Messages.',
        Markup.inlineKeyboard([
          [Markup.button.callback('💬 Open Private Chat', `msg:open:${res.conversation._id}`)],
          [Markup.button.callback('🏠 Main Menu', 'menu:home')],
        ])
      );
    }
    return ctx.reply('Connection request declined.', backToMenuKeyboard());
  });
}

async function handleActiveRandomChatRelay(ctx, bot) {
  const userId = ctx.state.dbUser?._id;
  if (!userId) return false;

  const activeSession = await RandomChatSession.findOne({
    participants: userId,
    status: RANDOM_CHAT_STATUS.ACTIVE,
  }).lean();

  if (!activeSession) return false;

  const partnerId = activeSession.participants.find((p) => String(p) !== String(userId));
  const blocked = await moderationService.isBlockedBetween(userId, partnerId);
  if (blocked) {
    await randomChatService.endSession({ sessionId: activeSession._id, userId });
    await ctx.reply('🚫 Chat ended due to block settings.', backToMenuKeyboard());
    return true;
  }

  const partner = await User.findById(partnerId).lean();
  if (!partner?.telegramId) {
    await ctx.reply('⚠️ Partner is unreachable.');
    return true;
  }

  await bot.telegram.sendChatAction(partner.telegramId, 'typing').catch(() => {});

  if (ctx.message?.text) {
    await bot.telegram.sendMessage(
      partner.telegramId,
      `💬 <b>Partner:</b> ${escapeHtml(ctx.message.text)}`,
      { parse_mode: 'HTML' }
    );
    return true;
  }
  if (ctx.message?.photo?.length) {
    const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
    await bot.telegram.sendPhoto(partner.telegramId, fileId, {
      caption: ctx.message.caption ? `Partner: ${ctx.message.caption}` : '📷 Photo from partner',
    });
    return true;
  }
  if (ctx.message?.voice) {
    await bot.telegram.sendVoice(partner.telegramId, ctx.message.voice.file_id);
    return true;
  }
  if (ctx.message?.sticker) {
    await bot.telegram.sendSticker(partner.telegramId, ctx.message.sticker.file_id);
    return true;
  }

  await ctx.reply('⚠️ Only text, photos, voice messages, and stickers are supported in random chat.');
  return true;
}

module.exports = {
  initiateRandomChat,
  registerRandomChatHandlers,
  handleActiveRandomChatRelay,
};
