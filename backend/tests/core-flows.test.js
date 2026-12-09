'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  connectTestDb,
  resetTestDb,
  disconnectTestDb,
  createMemoryRedis,
} = require('./helpers/testDb');
const { CURRENCY_TYPE, TRANSACTION_TYPE, SUBSCRIPTION_STATUS } = require('../src/config/constants');
const usersService = require('../src/modules/users/users.service');
const profilesService = require('../src/modules/profiles/profiles.service');
const matchingService = require('../src/modules/matching/matching.service');
const randomChatService = require('../src/modules/random-chat/randomChat.service');
const messagingService = require('../src/modules/messaging/messaging.service');
const walletService = require('../src/modules/wallet/wallet.service');
const subscriptionsService = require('../src/modules/subscriptions/subscriptions.service');
const giftsService = require('../src/modules/gifts/gifts.service');
const referralsService = require('../src/modules/referrals/referrals.service');
const moderationService = require('../src/modules/moderation/moderation.service');
const { Subscription } = require('../src/modules/subscriptions');

async function createVerifiedUser({ telegramId, gender, preferredGender, age, city, interests, referralCode = null }) {
  const { user } = await usersService.registerOrFetchTelegramUser({
    telegramId,
    username: `private_${telegramId}`,
    firstName: 'HiddenFirst',
    referralCode,
  });
  await usersService.acceptTermsAndConfirmAdult({
    userId: user._id,
    termsAccepted: true,
    isAdultConfirmed: true,
    age,
  });
  await usersService.completeAgeVerification({ userId: user._id, verified: true });
  await profilesService.upsertProfile(user._id, {
    displayName: `User ${telegramId}`,
    gender,
    preferredGender,
    age,
    preferredAgeMin: 18,
    preferredAgeMax: 45,
    city,
    bio: 'Looking for meaningful conversations and good coffee.',
    interests,
    photos: [{ fileId: `photo-${telegramId}`, isPrimary: true }],
  });
  return usersService.assertDatingEligible(user._id);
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

test('Underage and unverified users cannot access dating or matching features', async () => {
  const { user } = await usersService.registerOrFetchTelegramUser({ telegramId: 'unverified-1' });
  await assert.rejects(
    async () => profilesService.discoverProfiles(user._id),
    /Terms acceptance and 18\+ confirmation required/
  );

  await assert.rejects(
    async () =>
      usersService.acceptTermsAndConfirmAdult({
        userId: user._id,
        termsAccepted: true,
        isAdultConfirmed: true,
        age: 17,
      }),
    /strictly limited to adults/
  );
});

test('Smart matchmaking, private messaging, privacy protection, and blocking work end-to-end', async () => {
  const alice = await createVerifiedUser({
    telegramId: 'alice-1',
    gender: 'female',
    preferredGender: 'male',
    age: 26,
    city: 'Vienna',
    interests: ['music', 'travel', 'coffee'],
  });
  const bob = await createVerifiedUser({
    telegramId: 'bob-1',
    gender: 'male',
    preferredGender: 'female',
    age: 28,
    city: 'Vienna',
    interests: ['music', 'hiking'],
  });

  // Public profile never exposes private Telegram username or telegramId
  const publicBob = await profilesService.getPublicProfile(alice._id, bob._id);
  assert.equal(publicBob.username, undefined);
  assert.equal(publicBob.telegramId, undefined);
  assert.equal(publicBob.displayName, 'User bob-1');
  assert.equal(publicBob.photos.length, 1);
  assert.equal(publicBob.photos[0].fileId, 'photo-bob-1');

  const smart = await matchingService.getSmartMatches(alice._id);
  assert.equal(smart.length, 1);
  assert.equal(smart[0].profile.userId, String(bob._id));

  // Mutual like creates Match + Conversation
  const res1 = await matchingService.interactWithProfile({
    actorId: alice._id,
    targetId: bob._id,
    action: 'like',
  });
  assert.equal(res1.matched, false);

  const res2 = await matchingService.interactWithProfile({
    actorId: bob._id,
    targetId: alice._id,
    action: 'like',
  });
  assert.equal(res2.matched, true);
  assert.ok(res2.conversation);

  // Send and read private message
  const msg = await messagingService.sendMessage({
    senderId: alice._id,
    conversationId: res2.conversation._id,
    text: 'Hey Bob!',
  });
  assert.equal(msg.text, 'Hey Bob!');

  const messagesPage = await messagingService.getMessages(bob._id, res2.conversation._id);
  assert.equal(messagesPage.items.length, 1);
  await messagingService.markConversationRead(bob._id, res2.conversation._id);

  // Blocking stops further messages & gifts
  await moderationService.blockUser({ blockerId: bob._id, blockedId: alice._id });
  await assert.rejects(
    async () =>
      messagingService.sendMessage({
        senderId: alice._id,
        conversationId: res2.conversation._id,
        text: 'Are you there?',
      }),
    /blocked/
  );
});

test('Random matchmaking charges coins ONLY after successful connection and not on failed match', async () => {
  const redis = createMemoryRedis();
  const userA = await createVerifiedUser({
    telegramId: 'rc-a',
    gender: 'male',
    preferredGender: 'female',
    age: 25,
    city: 'Prague',
    interests: ['art'],
  });
  const userB = await createVerifiedUser({
    telegramId: 'rc-b',
    gender: 'female',
    preferredGender: 'male',
    age: 24,
    city: 'Prague',
    interests: ['art'],
  });

  await walletService.creditWallet({
    userId: userA._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 20,
    type: TRANSACTION_TYPE.PURCHASE,
  });
  await walletService.creditWallet({
    userId: userB._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 20,
    type: TRANSACTION_TYPE.PURCHASE,
  });

  const initialA = (await walletService.getWalletSummary(userA._id)).coinBalance;
  const initialB = (await walletService.getWalletSummary(userB._id)).coinBalance;

  // User A looks for partner alone -> queued, 0 coins charged
  const attemptA = await randomChatService.findAndConnectPartner(userA._id, redis);
  assert.equal(attemptA.matched, false);
  assert.equal(attemptA.queued, true);
  assert.equal((await walletService.getWalletSummary(userA._id)).coinBalance, initialA);

  // User B enters -> pairs with User A -> both charged 2 coins each (default pricing)
  const attemptB = await randomChatService.findAndConnectPartner(userB._id, redis);
  assert.equal(attemptB.matched, true);
  assert.ok(attemptB.session);

  assert.equal((await walletService.getWalletSummary(userA._id)).coinBalance, initialA - 2);
  assert.equal((await walletService.getWalletSummary(userB._id)).coinBalance, initialB - 2);

  // Convert random chat to permanent match
  await randomChatService.requestConnection({ sessionId: attemptB.session._id, userId: userA._id });
  const converted = await randomChatService.respondConnectionRequest({
    sessionId: attemptB.session._id,
    userId: userB._id,
    accept: true,
  });
  assert.equal(converted.converted, true);
  assert.ok(converted.conversation);
});

test('VIP subscriptions, virtual gifts, referrals, and daily rewards enforce business and anti-abuse rules', async () => {
  const referrer = await createVerifiedUser({
    telegramId: 'ref-1',
    gender: 'male',
    preferredGender: 'female',
    age: 29,
    city: 'Madrid',
    interests: ['tech', 'cinema'],
  });

  // Referred user registers with referrer's code and completes verification + profile -> both rewarded
  const referred = await createVerifiedUser({
    telegramId: 'ref-2',
    gender: 'female',
    preferredGender: 'male',
    age: 27,
    city: 'Madrid',
    interests: ['cinema'],
    referralCode: referrer.referralCode,
  });

  const referrerWallet = await walletService.getWalletSummary(referrer._id);
  const referredWallet = await walletService.getWalletSummary(referred._id);
  // Referrer got 20 (referral), referred got 15 (profile completion) + 10 (referral welcome)
  assert.ok(referrerWallet.coinBalance >= 20);
  assert.ok(referredWallet.coinBalance >= 25);

  // Daily check-in reward is idempotent per day
  const daily1 = await referralsService.claimDailyReward(referrer._id);
  assert.ok(daily1.claim);
  await assert.rejects(
    async () => referralsService.claimDailyReward(referrer._id),
    /already been claimed/
  );

  // Gift purchase
  const gifts = await giftsService.listGifts({ activeOnly: true });
  const rose = gifts.find((g) => g.slug === 'rose');
  const giftRes = await giftsService.sendGift({
    senderId: referrer._id,
    recipientId: referred._id,
    giftId: rose._id,
    message: 'Hello!',
  });
  assert.ok(giftRes.giftTransaction);

  // VIP subscription & expiry worker
  await walletService.creditWallet({
    userId: referrer._id,
    currencyType: CURRENCY_TYPE.COIN,
    amount: 300,
    type: TRANSACTION_TYPE.PURCHASE,
  });
  const plans = await subscriptionsService.listPlans({ activeOnly: true });
  const monthly = plans.find((p) => p.slug === 'vip-monthly');
  const subRes = await subscriptionsService.subscribe({
    userId: referrer._id,
    planId: monthly._id,
    paymentMethod: 'coins',
  });
  assert.equal(subRes.subscription.status, SUBSCRIPTION_STATUS.ACTIVE);

  // Simulate expiration and run worker cleanup
  await Subscription.updateOne(
    { _id: subRes.subscription._id },
    { $set: { expiresAt: new Date(Date.now() - 1000) } }
  );
  const expiredCount = await subscriptionsService.expireDueSubscriptions();
  assert.equal(expiredCount, 1);
});
