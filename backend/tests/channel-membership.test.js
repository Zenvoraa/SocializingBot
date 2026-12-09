'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  connectTestDb,
  resetTestDb,
  disconnectTestDb,
} = require('./helpers/testDb');
const { PlatformSetting } = require('../src/modules/users');
const channelMembershipService = require('../src/modules/bot/channelMembership.service');

test.before(async () => {
  await connectTestDb();
});

test.beforeEach(async () => {
  await resetTestDb();
});

test.after(async () => {
  await disconnectTestDb();
});

test('required channel verification confirms the bot is an administrator', async () => {
  const fakeTelegram = {
    getChat: async () => ({ id: -1001234567890, type: 'channel', title: 'Nexora News', username: 'nexora_news' }),
    getMe: async () => ({ id: 777 }),
    getChatMember: async (_chatId, userId) => ({ status: userId === 777 ? 'administrator' : 'member' }),
  };

  const channel = await channelMembershipService.verifyChannel({ chatId: '@nexora_news' }, fakeTelegram);
  assert.equal(channel.chatId, '-1001234567890');
  assert.equal(channel.title, 'Nexora News');
  assert.equal(channel.joinUrl, 'https://t.me/nexora_news');
});

test('required channel verification rejects a bot that is not an administrator', async () => {
  const fakeTelegram = {
    getChat: async () => ({ id: -1001234567890, type: 'channel', title: 'Nexora News' }),
    getMe: async () => ({ id: 777 }),
    getChatMember: async () => ({ status: 'member' }),
  };

  await assert.rejects(
    channelMembershipService.verifyChannel({
      chatId: '-1001234567890',
      joinUrl: 'https://t.me/+InviteCode',
    }, fakeTelegram),
    /not an administrator/
  );
});

test('membership check allows disabled configuration and detects missing channel members', async () => {
  const disabled = await channelMembershipService.checkMembership({
    telegram: { getChatMember: async () => ({ status: 'left' }) },
    telegramId: '12345',
  });
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.allowed, true);

  await PlatformSetting.create({
    key: 'required_channel_membership',
    category: 'bot',
    value: {
      enabled: true,
      channels: [
        { chatId: '-1001234567890', title: 'Nexora News', joinUrl: 'https://t.me/nexora_news' },
      ],
    },
  });

  const missing = await channelMembershipService.checkMembership({
    telegram: { getChatMember: async () => ({ status: 'left' }) },
    telegramId: '12345',
  });
  assert.equal(missing.enabled, true);
  assert.equal(missing.allowed, false);
  assert.equal(missing.missingChannels.length, 1);

  const member = await channelMembershipService.checkMembership({
    telegram: { getChatMember: async () => ({ status: 'member' }) },
    telegramId: '12345',
  });
  assert.equal(member.allowed, true);
});
