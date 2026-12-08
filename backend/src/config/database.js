'use strict';

const mongoose = require('mongoose');
const { env } = require('./env');
const { logger } = require('./logger');

let isInitialized = false;

function registerMongoEvents() {
  if (isInitialized) return;
  isInitialized = true;

  mongoose.connection.on('connected', () => {
    logger.info('MongoDB connected successfully');
  });

  mongoose.connection.on('error', (err) => {
    logger.error('MongoDB connection error', { error: err.message });
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });
}

async function connectDatabase(uri = env.mongodb.uri) {
  registerMongoEvents();

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    maxPoolSize: env.mongodb.maxPoolSize,
    minPoolSize: env.mongodb.minPoolSize,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    autoIndex: !env.isProduction,
  });

  return mongoose.connection;
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('MongoDB connection closed');
  }
}

async function checkDatabaseHealth() {
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
      return { status: 'down', readyState: mongoose.connection.readyState };
    }
    const start = Date.now();
    await mongoose.connection.db.admin().ping();
    return {
      status: 'up',
      latencyMs: Date.now() - start,
      readyState: mongoose.connection.readyState,
    };
  } catch (err) {
    return {
      status: 'down',
      error: err.message,
      readyState: mongoose.connection.readyState,
    };
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  checkDatabaseHealth,
  mongoose,
};
