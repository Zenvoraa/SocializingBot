'use strict';

const path = require('path');
const dotenv = require('dotenv');
const Joi = require('joi');

// Load .env from project root first, then backend/.env if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(4000),
  APP_NAME: Joi.string().trim().min(1).default('PulseMatch'),
  APP_URL: Joi.string().uri({ scheme: ['http', 'https'] }).default('http://localhost:4000'),
  ADMIN_URL: Joi.string().uri({ scheme: ['http', 'https'] }).default('http://localhost:3000'),

  MONGODB_URI: Joi.string().trim().min(1).default('mongodb://127.0.0.1:27017/datingbot'),
  MONGODB_MAX_POOL_SIZE: Joi.number().integer().min(1).max(200).default(20),
  MONGODB_MIN_POOL_SIZE: Joi.number().integer().min(0).max(50).default(2),

  REDIS_URL: Joi.string().trim().min(1).default('redis://127.0.0.1:6379'),
  REDIS_KEY_PREFIX: Joi.string().trim().min(1).default('datingbot:'),

  TELEGRAM_BOT_TOKEN: Joi.string().allow('').default(''),
  TELEGRAM_BOT_USERNAME: Joi.string().allow('').default(''),
  TELEGRAM_WEBHOOK_DOMAIN: Joi.string().allow('').default(''),
  TELEGRAM_WEBHOOK_SECRET: Joi.string().allow('').default(''),
  TELEGRAM_USE_WEBHOOK: Joi.boolean().truthy('true').falsy('false').default(false),
  MAIN_OWNER_TELEGRAM_ID: Joi.string()
    .allow('')
    .pattern(/^(?:\d{5,20})?$/)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().pattern(/^\d{5,20}$/).required(),
      otherwise: Joi.string().allow('').default(''),
    }),

  JWT_ACCESS_SECRET: Joi.string()
    .empty('')
    .min(16)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(32).required(),
      otherwise: Joi.string().default('dev_access_secret_change_in_production_32ch'),
    }),
  JWT_REFRESH_SECRET: Joi.string()
    .empty('')
    .min(16)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(32).required(),
      otherwise: Joi.string().default('dev_refresh_secret_change_in_production_32c'),
    }),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  ENCRYPTION_KEY: Joi.string()
    .empty('')
    .min(16)
    .when('NODE_ENV', {
      is: 'production',
      then: Joi.string().min(32).required(),
      otherwise: Joi.string().default('dev_encryption_key_change_in_prod_32'),
    }),
  INTERNAL_SERVICE_SECRET: Joi.string().allow('').default(''),
  BCRYPT_ROUNDS: Joi.number().integer().min(8).max(15).default(12),

  RATE_LIMIT_WINDOW_MS: Joi.number().integer().min(1000).default(900000),
  RATE_LIMIT_MAX_REQUESTS: Joi.number().integer().min(10).default(150),
  LOG_LEVEL: Joi.string()
    .valid('error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly')
    .default('info'),

  ADMIN_SEED_EMAIL: Joi.string().email().default('admin@example.com'),
  ADMIN_SEED_PASSWORD: Joi.string().empty('').min(8).default('ChangeMeStrongPassword123!'),
})
  .unknown(true)
  .prefs({ convert: true });

function loadEnv(source = process.env) {
  const { value, error } = envSchema.validate(source, { abortEarly: false });
  if (error) {
    const details = error.details.map((d) => d.message).join('; ');
    throw new Error(`Environment validation failed: ${details}`);
  }

  return Object.freeze({
    nodeEnv: value.NODE_ENV,
    isProduction: value.NODE_ENV === 'production',
    isDevelopment: value.NODE_ENV === 'development',
    isTest: value.NODE_ENV === 'test',
    port: value.PORT,
    appName: value.APP_NAME,
    appUrl: value.APP_URL,
    adminUrl: value.ADMIN_URL,
    mongodb: {
      uri: value.MONGODB_URI,
      maxPoolSize: value.MONGODB_MAX_POOL_SIZE,
      minPoolSize: value.MONGODB_MIN_POOL_SIZE,
    },
    redis: {
      url: value.REDIS_URL,
      keyPrefix: value.REDIS_KEY_PREFIX,
    },
    telegram: {
      botToken: value.TELEGRAM_BOT_TOKEN,
      mainOwnerId: value.MAIN_OWNER_TELEGRAM_ID,
      botUsername: value.TELEGRAM_BOT_USERNAME,
      webhookDomain: value.TELEGRAM_WEBHOOK_DOMAIN,
      webhookSecret: value.TELEGRAM_WEBHOOK_SECRET,
      useWebhook: value.TELEGRAM_USE_WEBHOOK,
    },
    security: {
      jwtAccessSecret: value.JWT_ACCESS_SECRET,
      jwtRefreshSecret: value.JWT_REFRESH_SECRET,
      jwtAccessExpiresIn: value.JWT_ACCESS_EXPIRES_IN,
      jwtRefreshExpiresIn: value.JWT_REFRESH_EXPIRES_IN,
      encryptionKey: value.ENCRYPTION_KEY,
      internalServiceSecret: value.INTERNAL_SERVICE_SECRET,
      bcryptRounds: value.BCRYPT_ROUNDS,
    },
    rateLimit: {
      windowMs: value.RATE_LIMIT_WINDOW_MS,
      maxRequests: value.RATE_LIMIT_MAX_REQUESTS,
    },
    logging: {
      level: value.LOG_LEVEL,
    },
    adminSeed: {
      email: value.ADMIN_SEED_EMAIL,
      password: value.ADMIN_SEED_PASSWORD,
    },
  });
}

const env = loadEnv();

module.exports = {
  env,
  loadEnv,
  envSchema,
};
