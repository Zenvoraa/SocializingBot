'use strict';

const mongoose = require('mongoose');
const { seedDefaults } = require('../../src/services/seed.service');

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/datingbot_test';

async function connectTestDb() {
  if (mongoose.connection.readyState === 1) {
    return;
  }
  await mongoose.connect(TEST_DB_URI, { serverSelectionTimeoutMS: 5000 });
}

async function resetTestDb() {
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
  await seedDefaults();
}

async function disconnectTestDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

/**
 * Lightweight in-memory Redis subset adapter for tests when local Redis daemon is unavailable.
 */
function createMemoryRedis() {
  const kv = new Map();
  const zsets = new Map();
  const sets = new Map();

  return {
    status: 'ready',
    async get(key) {
      return kv.has(key) ? kv.get(key) : null;
    },
    async set(key, value, ...args) {
      const upper = args.map((a) => String(a).toUpperCase());
      const hasNx = upper.includes('NX');
      if (hasNx && kv.has(key)) return null;
      kv.set(key, String(value));
      return 'OK';
    },
    async del(key) {
      let count = 0;
      if (kv.delete(key)) count += 1;
      if (zsets.delete(key)) count += 1;
      if (sets.delete(key)) count += 1;
      return count;
    },
    async expire() {
      return 1;
    },
    async zadd(key, score, member) {
      if (!zsets.has(key)) zsets.set(key, new Map());
      const map = zsets.get(key);
      const isNew = !map.has(String(member));
      map.set(String(member), Number(score));
      return isNew ? 1 : 0;
    },
    async zrem(key, member) {
      const map = zsets.get(key);
      if (!map) return 0;
      return map.delete(String(member)) ? 1 : 0;
    },
    async zrange(key, start, stop) {
      const map = zsets.get(key);
      if (!map) return [];
      const sorted = Array.from(map.entries())
        .sort((a, b) => a[1] - b[1])
        .map(([m]) => m);
      return sorted.slice(start, stop === -1 ? undefined : stop + 1);
    },
    async zremrangebyscore(key, min, max) {
      const map = zsets.get(key);
      if (!map) return 0;
      const minVal = min === '-inf' ? -Infinity : Number(min);
      const maxVal = max === '+inf' ? Infinity : Number(max);
      let removed = 0;
      for (const [m, score] of map.entries()) {
        if (score >= minVal && score <= maxVal) {
          map.delete(m);
          removed += 1;
        }
      }
      return removed;
    },
    async sadd(key, member) {
      if (!sets.has(key)) sets.set(key, new Set());
      const s = sets.get(key);
      const before = s.size;
      s.add(String(member));
      return s.size - before;
    },
    async sismember(key, member) {
      const s = sets.get(key);
      return s && s.has(String(member)) ? 1 : 0;
    },
  };
}

module.exports = {
  connectTestDb,
  resetTestDb,
  disconnectTestDb,
  createMemoryRedis,
};
