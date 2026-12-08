'use strict';

const {
  RANDOM_CHAT_STATUS,
  CURRENCY_TYPE,
  TRANSACTION_TYPE,
  MATCH_STATUS,
  NOTIFICATION_TYPE,
} = require('../../config/constants');
const {
  ValidationError,
  NotFoundError,
  AuthorizationError,
  InsufficientBalanceError,
  RateLimitError,
} = require('../../utils/AppError');
const { buildPairKey } = require('../../utils/pairKey');
const { getRedisClient } = require('../../config/redis');
const RandomChatSession = require('./randomChatSession.model');
const { Match } = require('../matching');
const usersService = require('../users/users.service');
const moderationService = require('../moderation/moderation.service');
const walletService = require('../wallet/wallet.service');
const coinsService = require('../coins/coins.service');
const messagingService = require('../messaging/messaging.service');
const notificationsService = require('../notifications/notifications.service');

const QUEUE_KEY = 'rc:queue';
const QUEUE_TTL_MS = 120 * 1000;
const RECENT_PARTNER_TTL_SEC = 3600;
const COOLDOWN_TTL_SEC = 5;

function resolveRedis(injectedRedis) {
  const client = injectedRedis || getRedisClient();
  if (!client) {
    throw new Error('Redis client is required for random chat matchmaking');
  }
  return client;
}

async function ensureQueueEligibility(userId) {
  await usersService.assertDatingEligible(userId);
  const pricing = await coinsService.getActionCost('random_chat_connect');
  const wallet = await walletService.getOrCreateWallet(userId);

  if (wallet.isFrozen) {
    throw new AuthorizationError('Wallet is frozen', 'WALLET_FROZEN');
  }
  if (pricing.coinCost > 0 && wallet.coinBalance < pricing.coinCost) {
    throw new InsufficientBalanceError('Insufficient coins to start random chat', {
      required: pricing.coinCost,
      available: wallet.coinBalance,
      currencyType: CURRENCY_TYPE.COIN,
    });
  }

  const activeSession = await RandomChatSession.findOne({
    participants: userId,
    status: RANDOM_CHAT_STATUS.ACTIVE,
  }).lean();
  if (activeSession) {
    throw new ValidationError('You already have an active random chat session');
  }

  return pricing;
}

async function joinQueue(userId, injectedRedis = null) {
  const redis = resolveRedis(injectedRedis);
  const uid = String(userId);

  // Anti-abuse rapid queue spam guard
  const cooldownKey = `rc:cooldown:${uid}`;
  const acquiredCooldown = await redis.set(cooldownKey, '1', 'EX', COOLDOWN_TTL_SEC, 'NX');
  if (!acquiredCooldown) {
    throw new RateLimitError('Please wait a few seconds before rejoining the random chat queue');
  }

  await ensureQueueEligibility(userId);

  // Prune expired queue entries before enqueueing
  const expireBefore = Date.now() - QUEUE_TTL_MS;
  await redis.zremrangebyscore(QUEUE_KEY, '-inf', expireBefore);

  await redis.zadd(QUEUE_KEY, Date.now(), uid);
  return { queued: true, userId: uid };
}

async function leaveQueue(userId, injectedRedis = null) {
  const redis = resolveRedis(injectedRedis);
  await redis.zrem(QUEUE_KEY, String(userId));
  return { queued: false };
}

/**
 * Attempts to find and pair `userId` with an eligible queued partner.
 * IMPORTANT: Coins are charged ONLY after a successful connection is established.
 * Failed or empty matchmaking NEVER charges coins.
 */
async function findAndConnectPartner(userId, injectedRedis = null) {
  const redis = resolveRedis(injectedRedis);
  const uid = String(userId);

  const pricing = await ensureQueueEligibility(userId);

  // Acquire short matchmaker lock for the requesting user to prevent duplicate pairing
  const lockKey = `rc:lock:${uid}`;
  const locked = await redis.set(lockKey, '1', 'EX', 10, 'NX');
  if (!locked) {
    throw new ValidationError('Matchmaking already in progress');
  }

  try {
    const expireBefore = Date.now() - QUEUE_TTL_MS;
    await redis.zremrangebyscore(QUEUE_KEY, '-inf', expireBefore);

    const candidates = await redis.zrange(QUEUE_KEY, 0, 25);
    const blockedIds = new Set((await moderationService.getBlockedUserIds(userId)).map(String));

    for (const candidateId of candidates) {
      if (candidateId === uid || blockedIds.has(candidateId)) {
        continue;
      }

      // Prevent repeated recent pairings
      const wasRecent = await redis.sismember(`rc:recent:${uid}`, candidateId);
      if (wasRecent) {
        continue;
      }

      // Atomically claim candidate by removing from queue & locking candidate
      const candLockKey = `rc:lock:${candidateId}`;
      const candLocked = await redis.set(candLockKey, '1', 'EX', 10, 'NX');
      if (!candLocked) continue;

      try {
        const removedCount = await redis.zrem(QUEUE_KEY, candidateId);
        if (removedCount === 0) {
          continue; // Another worker/user already claimed this candidate
        }

        // Verify candidate still eligible & has balance before establishing session
        const candPricing = await ensureQueueEligibility(candidateId).catch(() => null);
        if (!candPricing) {
          continue;
        }

        await redis.zrem(QUEUE_KEY, uid);

        const session = await RandomChatSession.create({
          participants: [userId, candidateId],
          status: RANDOM_CHAT_STATUS.ACTIVE,
          startedAt: new Date(),
        });

        // Charge coins ONLY now that connection is established
        const txIds = [];
        let totalCharged = 0;

        if (pricing.coinCost > 0) {
          try {
            const debitA = await walletService.debitWallet({
              userId,
              currencyType: CURRENCY_TYPE.COIN,
              amount: pricing.coinCost,
              type: TRANSACTION_TYPE.DEBIT,
              idempotencyKey: `rc_connect:${session._id}:${uid}`,
              referenceType: 'random_chat',
              referenceId: String(session._id),
              description: 'Random chat connection fee',
            });
            txIds.push(debitA.transaction._id);
            totalCharged += pricing.coinCost;

            const debitB = await walletService.debitWallet({
              userId: candidateId,
              currencyType: CURRENCY_TYPE.COIN,
              amount: candPricing.coinCost,
              type: TRANSACTION_TYPE.DEBIT,
              idempotencyKey: `rc_connect:${session._id}:${candidateId}`,
              referenceType: 'random_chat',
              referenceId: String(session._id),
              description: 'Random chat connection fee',
            });
            txIds.push(debitB.transaction._id);
            totalCharged += candPricing.coinCost;
          } catch (chargeErr) {
            // Rollback session if billing failed mid-handshake; refund userA if already debited
            if (txIds.length === 1) {
              await walletService.refundTransaction({
                transactionId: txIds[0],
                idempotencyKey: `rc_abort_refund:${session._id}:${uid}`,
                reason: 'Random chat pairing aborted before completion',
              });
            }
            await RandomChatSession.deleteOne({ _id: session._id });
            throw chargeErr;
          }
        }

        session.coinsCharged = totalCharged;
        session.chargeTransactionIds = txIds;
        await session.save();

        await Promise.all([
          redis.sadd(`rc:recent:${uid}`, candidateId),
          redis.expire(`rc:recent:${uid}`, RECENT_PARTNER_TTL_SEC),
          redis.sadd(`rc:recent:${candidateId}`, uid),
          redis.expire(`rc:recent:${candidateId}`, RECENT_PARTNER_TTL_SEC),
        ]);

        return {
          matched: true,
          session,
          partnerId: candidateId,
        };
      } finally {
        await redis.del(candLockKey);
      }
    }

    // No suitable partner found — enqueue user without charging any coins
    await redis.zadd(QUEUE_KEY, Date.now(), uid);
    return {
      matched: false,
      queued: true,
      session: null,
      coinsCharged: 0,
    };
  } finally {
    await redis.del(lockKey);
  }
}

async function endSession({ sessionId, userId }) {
  const session = await RandomChatSession.findById(sessionId);
  if (!session) throw new NotFoundError('Random chat session not found');

  const isParticipant = session.participants.some((id) => String(id) === String(userId));
  if (!isParticipant) throw new AuthorizationError('Not a participant in this session');

  if (session.status !== RANDOM_CHAT_STATUS.ACTIVE) {
    return session;
  }

  session.status = RANDOM_CHAT_STATUS.ENDED;
  session.endedAt = new Date();
  session.endedBy = userId;
  await session.save();

  return session;
}

async function requestConnection({ sessionId, userId }) {
  const session = await RandomChatSession.findById(sessionId);
  if (!session) throw new NotFoundError('Random chat session not found');

  const isParticipant = session.participants.some((id) => String(id) === String(userId));
  if (!isParticipant) throw new AuthorizationError('Not a participant in this session');

  if (session.connectionRequestedBy) {
    if (String(session.connectionRequestedBy) !== String(userId)) {
      return respondConnectionRequest({ sessionId, userId, accept: true });
    }
    return { session, converted: false };
  }

  session.connectionRequestedBy = userId;
  await session.save();

  const partnerId = session.participants.find((id) => String(id) !== String(userId));
  await notificationsService.notifyUser({
    userId: partnerId,
    type: NOTIFICATION_TYPE.MATCH,
    title: 'Random Chat Connection Request',
    body: 'Your chat partner wants to add you as a permanent match!',
    data: { sessionId: String(session._id) },
  });

  return { session, converted: false };
}

async function respondConnectionRequest({ sessionId, userId, accept }) {
  const session = await RandomChatSession.findById(sessionId);
  if (!session) throw new NotFoundError('Random chat session not found');

  const isParticipant = session.participants.some((id) => String(id) === String(userId));
  if (!isParticipant || !session.connectionRequestedBy) {
    throw new AuthorizationError('No pending connection request for this user');
  }
  if (String(session.connectionRequestedBy) === String(userId)) {
    throw new ValidationError('Cannot accept your own connection request');
  }

  if (!accept) {
    session.connectionRequestedBy = null;
    await session.save();
    return { session, converted: false };
  }

  const [userA, userB] = session.participants;
  const blocked = await moderationService.isBlockedBetween(userA, userB);
  if (blocked) {
    throw new AuthorizationError('Users are blocked');
  }

  const pairKey = buildPairKey(userA, userB);
  const match = await Match.findOneAndUpdate(
    { pairKey },
    {
      $set: {
        users: [userA, userB],
        pairKey,
        initiatedBy: session.connectionRequestedBy,
        status: MATCH_STATUS.MATCHED,
        matchedAt: new Date(),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  const conversation = await messagingService.getOrCreateConversation(userA, userB, match._id);

  session.status = RANDOM_CHAT_STATUS.CONVERTED;
  session.endedAt = session.endedAt || new Date();
  session.convertedMatchId = match._id;
  await session.save();

  return { session, converted: true, match, conversation };
}

async function cleanupStaleQueueEntries(injectedRedis = null) {
  const redis = resolveRedis(injectedRedis);
  if (!redis || redis.status !== 'ready') return 0;
  const expireBefore = Date.now() - QUEUE_TTL_MS;
  return redis.zremrangebyscore(QUEUE_KEY, '-inf', expireBefore);
}

module.exports = {
  joinQueue,
  leaveQueue,
  findAndConnectPartner,
  endSession,
  requestConnection,
  respondConnectionRequest,
  cleanupStaleQueueEntries,
};
