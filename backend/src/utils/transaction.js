'use strict';

const mongoose = require('mongoose');

let cachedReplicaSetSupport = null;

async function supportsReplicaSetTransactions() {
  if (cachedReplicaSetSupport !== null) {
    return cachedReplicaSetSupport;
  }
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return false;
    }
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    cachedReplicaSetSupport = Boolean(hello.setName || hello.msg === 'isdbgrid');
    return cachedReplicaSetSupport;
  } catch {
    return false;
  }
}

function resetReplicaSetCache() {
  cachedReplicaSetSupport = null;
}

/**
 * Executes `work(session)` inside a MongoDB ACID transaction when running
 * against a replica set / mongos, or runs `work(null)` directly on standalone
 * MongoDB instances (relying on atomic document operations and unique keys).
 */
async function runInTransaction(work) {
  const canTransact = await supportsReplicaSetTransactions();
  if (!canTransact) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

module.exports = {
  runInTransaction,
  supportsReplicaSetTransactions,
  resetReplicaSetCache,
};
