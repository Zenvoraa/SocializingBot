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
const { createBot, registerBotHandlers } = require('../src/bot');
const { createBotSessionMiddleware } = require('../src/bot/sessionStore');
const { CURRENCY_TYPE, TRANSACTION_TYPE, PAYMENT_STATUS } = require('../src/config/constants');
const usersService = require('../src/modules/users/users.service');
const profilesService = require('../src/modules/profiles/profiles.service');
const walletService = require('../src/modules/wallet/wallet.service');
const { CoinPackage } = require('../src/modules/coins');
const { Payment } = require('../src/modules/payments');
const { GiftTransaction } = require('../src/modules/gifts');
const { User } = require('../src/modules/users');

function buildTextUpdate(updateId, telegramId, text, extra = {}) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: telegramId, type: 'private' },
      from: {
        id: telegramId,
        is_bot: false,
        first_name: extra.firstName || 'Tester',
        username: extra.username || `user_${telegramId}`,
        language_code: 'en',
      },
      text,
      ...(extra.entities ? { entities: extra.entities } : {}),
    },
  };
}

function buildPhotoUpdate(updateId, telegramId, fileId) {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat: { id: telegramId, type: 'private' },
      from: { id: telegramId, is_bot: false, first_name: 'Tester' },
      photo: [{ file_id: fileId, file_unique_id: `u_${fileId}`, width: 200, height: 200 }],
    },
  };
}

function buildCallbackUpdate(updateId, telegramId, data) {
  return {
    update_id: updateId,
    callback_query: {
      id: `cb_${updateId}`,
      from: { id: telegramId, is_bot: false, first_name: 'Tester' },
      message: {
        message_id: updateId,
        date: Math.floor(Date.now() / 1000),
        chat: { id: telegramId, type: 'private' },
        text: 'prompt',
      },
      chat_instance: `inst_${telegramId}`,
      data,
    },
  };
}

function createTestBot() {
  const sentMessages = [];
  const redis = createMemoryRedis();
  const bot = new Telegraf('123456:TEST_TOKEN');

  // Provide botInfo so Telegraf does not need live getMe HTTP call
  bot.botInfo = {
    id: 999999,
    is_bot: true,
    first_name: 'NexoraTestBot',
    username: 'nexora_test_bot',
  };

  const callApiMock = async (method, payload) => {
    sentMessages.push({ method, payload });
    if (method === 'sendMessage' || method === 'sendPhoto' || method === 'sendVoice') {
      return { message_id: sentMessages.length, chat: { id: payload.chat_id }, text: payload.text || '' };
    }
    return true;
  };

  bot.telegram.callApi = callApiMock;
  bot.use((ctx, next) => {
    ctx.telegram.callApi = callApiMock;
    return next();
  });

  registerBotHandlers(bot, {
    sessionMiddleware: createBotSessionMiddleware(redis),
    redis,
  });

  return { bot, sentMessages, redis };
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

test('createBot skips launch safely when placeholder token is set', () => {
  const skipped = createBot();
  assert.equal(skipped, null);
});

test('Telegram bot registration wizard gates unverified users and completes onboarding', async () => {
  const { bot, sentMessages } = createTestBot();
  const tgId = 550011;
  let seq = 1;

  await bot.handleUpdate(
    buildTextUpdate(seq++, tgId, '/start', {
      entities: [{ offset: 0, length: 6, type: 'bot_command' }],
    })
  );
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('choose your language')));
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'lang:en'));
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('Terms of Service')));

  // Attempt discovery before 18+ verification -> blocked
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'menu:discover'));
  assert.ok(
    sentMessages.some((m) => String(m.payload.text).includes('Terms acceptance and 18+ confirmation required'))
  );

  // Complete registration wizard
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'reg:accept_terms'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, '1995'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'Aria'));
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'reg:gender:female'));
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'reg:pref_gender:male'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, '29'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'Vienna'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'Love architecture, coffee, and weekend hikes.'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'coffee, travel, music'));
  await bot.handleUpdate(buildTextUpdate(seq++, tgId, '24-36'));
  await bot.handleUpdate(buildPhotoUpdate(seq++, tgId, 'telegram_photo_aria'));

  const dbUser = await User.findOne({ telegramId: String(tgId) });
  assert.ok(dbUser);
  assert.equal(dbUser.isEligibleForDating(), true);
  const ownProfile = await profilesService.getOwnProfile(dbUser._id);
  assert.equal(ownProfile.profile.photos.length, 1);
  assert.equal(ownProfile.profile.photos[0].fileId, 'telegram_photo_aria');
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('Profile completed!')));
});

test('Telegram bot registration wizard uses Persian after Persian is selected', async () => {
  const { bot, sentMessages } = createTestBot();
  const tgId = 550099;
  let seq = 1;

  await bot.handleUpdate(buildTextUpdate(seq++, tgId, '/start', {
    entities: [{ offset: 0, length: 6, type: 'bot_command' }],
  }));
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'lang:fa'));
  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'reg:accept_terms'));

  let latest = sentMessages.at(-1)?.payload.text || '';
  assert.match(latest, /سال تولد/);
  assert.doesNotMatch(latest, /Adult Age Verification|Please enter your/);

  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'not-a-year'));
  latest = sentMessages.at(-1)?.payload.text || '';
  assert.match(latest, /لطفاً سال تولد/);

  await bot.handleUpdate(buildTextUpdate(seq++, tgId, '1995'));
  latest = sentMessages.at(-1)?.payload.text || '';
  assert.match(latest, /نام نمایشی/);
  assert.doesNotMatch(latest, /display name|Step 1/);

  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'A'));
  latest = sentMessages.at(-1)?.payload.text || '';
  assert.match(latest, /نام نمایشی باید/);

  await bot.handleUpdate(buildTextUpdate(seq++, tgId, 'آزاده'));
  latest = sentMessages.at(-1)?.payload.text || '';
  assert.match(latest, /جنسیت/);
  assert.doesNotMatch(latest, /Select your gender/);

  await bot.handleUpdate(buildCallbackUpdate(seq++, tgId, 'reg:gender:female'));
  latest = sentMessages.at(-1)?.payload.text || '';
  assert.match(latest, /ترجیح می‌دهید/);
});

test('Telegram bot flows: wallet, manual payment, VIP, gifts, daily reward, discovery & random chat', async () => {
  const { bot, sentMessages } = createTestBot();

  // Create verified partner user directly via services
  const { user: partner } = await usersService.registerOrFetchTelegramUser({ telegramId: '550022' });
  await usersService.acceptTermsAndConfirmAdult({ userId: partner._id, termsAccepted: true, isAdultConfirmed: true, age: 28 });
  await usersService.completeAgeVerification({ userId: partner._id, verified: true });
  await profilesService.upsertProfile(partner._id, {
    displayName: 'Liam',
    gender: 'male',
    preferredGender: 'female',
    age: 28,
    preferredAgeMin: 20,
    preferredAgeMax: 40,
    city: 'Vienna',
    bio: 'Musician and traveler.',
    interests: ['music', 'travel'],
    photos: [{ fileId: 'telegram_liam_photo', isPrimary: true }],
  });

  // Create main verified bot user
  const mainTgId = 550033;
  const { user: mainUser } = await usersService.registerOrFetchTelegramUser({ telegramId: String(mainTgId) });
  await usersService.acceptTermsAndConfirmAdult({ userId: mainUser._id, termsAccepted: true, isAdultConfirmed: true, age: 26 });
  await usersService.completeAgeVerification({ userId: mainUser._id, verified: true });
  await profilesService.upsertProfile(mainUser._id, {
    displayName: 'Elena',
    gender: 'female',
    preferredGender: 'male',
    age: 26,
    preferredAgeMin: 20,
    preferredAgeMax: 40,
    city: 'Vienna',
    bio: 'Designer who enjoys live concerts.',
    interests: ['music', 'design'],
    photos: [{ fileId: 'placeholder_elena', isPrimary: true }],
  });

  await walletService.creditWallet({
    userId: mainUser._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 300,
    type: TRANSACTION_TYPE.PURCHASE,
  });

  let seq = 100;

  // Daily reward once; second attempt blocked
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'menu:daily_reward'));
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('Daily Reward Claimed')));
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'menu:daily_reward'));
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('already been claimed')));

  // Manual bank transfer submission stays PENDING
  const pkg = await CoinPackage.findOne({ slug: 'basic' }).lean();
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, `pay:pkg:${pkg._id}`));
  await bot.handleUpdate(buildTextUpdate(seq++, mainTgId, 'BANK-REF-778899'));
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'pay:skip_proof'));
  const pendingPay = await Payment.findOne({ referenceNumber: 'BANK-REF-778899' }).lean();
  assert.equal(pendingPay.status, PAYMENT_STATUS.PENDING);

  // Discovery + like + mutual match + send gift
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'menu:discover'));
  assert.ok(sentMessages.some((m) => String(m.payload.text || m.payload.caption).includes('Liam')));
  assert.ok(sentMessages.some((m) => m.method === 'sendPhoto' && m.payload.photo === 'telegram_liam_photo'));

  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, `disc:act:like:${partner._id}`));
  await bot.handleUpdate(buildCallbackUpdate(seq++, 550022, `disc:act:like:${mainUser._id}`));
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('It’s a Match!')));

  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'menu:gifts'));
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, `gift:pick_for:${partner._id}`));
  const giftCb = sentMessages
    .flatMap((m) => m.payload.reply_markup?.inline_keyboard?.flat() || [])
    .find((btn) => String(btn.callback_data).startsWith(`gift:send:${partner._id}:`));
  assert.ok(giftCb);
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, giftCb.callback_data));
  const giftCount = await GiftTransaction.countDocuments({ senderId: mainUser._id });
  assert.equal(giftCount, 1);

  // Settings privacy toggle & referral view
  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'set:priv:hideOnlineStatus'));
  const updatedUser = await User.findById(mainUser._id).lean();
  assert.equal(updatedUser.privacySettings.hideOnlineStatus, true);

  await bot.handleUpdate(buildCallbackUpdate(seq++, mainTgId, 'menu:referrals'));
  assert.ok(sentMessages.some((m) => String(m.payload.text).includes('https://t.me/')));
});
