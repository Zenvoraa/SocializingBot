'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Telegraf } = require('telegraf');
const {
  connectTestDb,
  resetTestDb,
  disconnectTestDb,
  createMemoryRedis,
} = require('./helpers/testDb');
const { registerBotHandlers } = require('../src/bot');
const { createBotSessionMiddleware } = require('../src/bot/sessionStore');
const { User } = require('../src/modules/users');
const { Profile } = require('../src/modules/profiles');

function callbackUpdate(updateId, telegramId, data) {
  return {
    update_id: updateId,
    callback_query: {
      id: `photo_cb_${updateId}`,
      from: { id: telegramId, is_bot: false, first_name: 'Photo Tester' },
      message: {
        message_id: updateId,
        date: Math.floor(Date.now() / 1000),
        chat: { id: telegramId, type: 'private' },
        text: 'prompt',
      },
      chat_instance: `photo_inst_${telegramId}`,
      data,
    },
  };
}

function textUpdate(updateId, telegramId, text, entities = []) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: telegramId, type: 'private' },
      from: { id: telegramId, is_bot: false, first_name: 'Photo Tester', language_code: 'en' },
      text,
      ...(entities.length ? { entities } : {}),
    },
  };
}

test.before(async () => {
  await connectTestDb();
});

test.beforeEach(async () => {
  await resetTestDb();
});

test.after(async () => {
  await disconnectTestDb();
});

test('registration can be completed without adding an optional profile photo', async () => {
  const sent = [];
  const redis = createMemoryRedis();
  const bot = new Telegraf('123456:TEST_TOKEN');
  bot.botInfo = { id: 999999, is_bot: true, first_name: 'PhotoTestBot', username: 'photo_test_bot' };
  const callApi = async (method, payload) => {
    sent.push({ method, payload });
    if (method === 'sendMessage') {
      return { message_id: sent.length, chat: { id: payload.chat_id }, text: payload.text || '' };
    }
    return true;
  };
  bot.telegram.callApi = callApi;
  bot.use((ctx, next) => {
    ctx.telegram.callApi = callApi;
    return next();
  });
  registerBotHandlers(bot, {
    sessionMiddleware: createBotSessionMiddleware(redis),
    redis,
  });

  const telegramId = 550099;
  let updateId = 1;
  await bot.handleUpdate(textUpdate(updateId++, telegramId, '/start', [
    { offset: 0, length: 6, type: 'bot_command' },
  ]));
  await bot.handleUpdate(callbackUpdate(updateId++, telegramId, 'lang:en'));
  await bot.handleUpdate(callbackUpdate(updateId++, telegramId, 'reg:accept_terms'));
  await bot.handleUpdate(textUpdate(updateId++, telegramId, '1995'));
  await bot.handleUpdate(textUpdate(updateId++, telegramId, 'Taylor'));
  await bot.handleUpdate(callbackUpdate(updateId++, telegramId, 'reg:gender:non_binary'));
  await bot.handleUpdate(callbackUpdate(updateId++, telegramId, 'reg:pref_gender:all'));
  await bot.handleUpdate(textUpdate(updateId++, telegramId, 'Amsterdam'));
  await bot.handleUpdate(textUpdate(updateId++, telegramId, 'Enjoys thoughtful conversations and exploring new places.'));
  await bot.handleUpdate(textUpdate(updateId++, telegramId, 'books, travel, art'));
  await bot.handleUpdate(textUpdate(updateId++, telegramId, '22-40'));
  await bot.handleUpdate(callbackUpdate(updateId++, telegramId, 'reg:photo:skip'));

  const user = await User.findOne({ telegramId: String(telegramId) });
  assert.ok(user);
  assert.equal(user.isEligibleForDating(), true);
  const profile = await Profile.findOne({ userId: user._id }).lean();
  assert.ok(profile);
  assert.deepEqual(profile.photos, []);
  assert.ok(sent.some((item) => String(item.payload.text).includes('Profile completed!')));
});
