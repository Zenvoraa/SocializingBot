'use strict';

const { Telegraf } = require('telegraf');
const { env } = require('../../config/env');
const { PlatformSetting } = require('../users');

const SETTING_KEY = 'required_channel_membership';
let telegramClient = null;

function getTelegram(telegram = null) {
  if (telegram) return telegram;
  if (!env.telegram.botToken || env.telegram.botToken.startsWith('replace_with_')) {
    throw new Error('Telegram bot token is not configured.');
  }
  if (!telegramClient) telegramClient = new Telegraf(env.telegram.botToken).telegram;
  return telegramClient;
}

async function getRequiredChannels() {
  const setting = await PlatformSetting.findOne({ key: SETTING_KEY }).lean();
  const value = setting?.value || {};
  return {
    enabled: Boolean(value.enabled),
    channels: Array.isArray(value.channels) ? value.channels : [],
  };
}

function isValidJoinUrl(value) {
  return typeof value === 'string' && /^https:\/\/t\.me\/[A-Za-z0-9_+/-]+(?:\?.*)?$/i.test(value);
}

async function verifyChannel({ chatId, joinUrl = '' }, telegram = null) {
  const api = getTelegram(telegram);
  const normalizedId = String(chatId || '').trim();
  if (!normalizedId) throw new Error('Channel ID or username is required.');

  let chat;
  try {
    chat = await api.getChat(normalizedId);
  } catch (error) {
    throw new Error(`Telegram could not find channel "${normalizedId}". Check the channel ID/username and make sure the bot has access. Details: ${error.description || error.message}`);
  }

  if (chat.type !== 'channel') {
    throw new Error('The provided Telegram chat is not a channel.');
  }

  const botInfo = await api.getMe();
  let botMember;
  try {
    botMember = await api.getChatMember(chat.id, botInfo.id);
  } catch (error) {
    throw new Error(`Could not verify the bot administrator role in "${chat.title}". Add the bot as a channel administrator and try again. Details: ${error.description || error.message}`);
  }

  if (!['administrator', 'creator'].includes(botMember.status)) {
    throw new Error(`The bot is not an administrator in "${chat.title}". Promote the bot to channel administrator before saving this channel.`);
  }

  const finalJoinUrl = String(joinUrl || '').trim() || (chat.username ? `https://t.me/${chat.username}` : '');
  if (!isValidJoinUrl(finalJoinUrl)) {
    throw new Error('A valid public t.me channel link or private channel invite link is required.');
  }

  return {
    chatId: String(chat.id),
    title: chat.title || chat.username || normalizedId,
    username: chat.username || null,
    joinUrl: finalJoinUrl,
  };
}

async function checkMembership({ telegram = null, telegramId }) {
  const config = await getRequiredChannels();
  if (!config.enabled) {
    return { enabled: false, allowed: true, missingChannels: [] };
  }
  if (config.channels.length === 0) {
    return { enabled: true, allowed: false, unavailable: true, missingChannels: [] };
  }

  const api = getTelegram(telegram);
  const missingChannels = [];
  for (const channel of config.channels) {
    try {
      const member = await api.getChatMember(channel.chatId, telegramId);
      const isMember =
        ['creator', 'administrator', 'member'].includes(member.status) ||
        (member.status === 'restricted' && member.is_member === true);
      if (!isMember) missingChannels.push(channel);
    } catch (error) {
      return {
        enabled: true,
        allowed: false,
        unavailable: true,
        missingChannels: [],
        error: error.description || error.message,
      };
    }
  }

  return {
    enabled: true,
    allowed: missingChannels.length === 0,
    missingChannels,
  };
}

module.exports = {
  SETTING_KEY,
  getRequiredChannels,
  verifyChannel,
  checkMembership,
  isValidJoinUrl,
};
