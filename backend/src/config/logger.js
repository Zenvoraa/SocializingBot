'use strict';

const { createLogger, format, transports } = require('winston');
const { env } = require('./env');

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'authorization',
  'cookie',
  'jwt',
  'encryptionKey',
  'twoFactorSecret',
  'phoneNumber',
  'telegramToken',
  'botToken',
]);

function redactSensitive(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(redactSensitive);
  }
  if (typeof value === 'object') {
    if (value instanceof Error) {
      return {
        message: value.message,
        name: value.name,
        code: value.code,
        stack: env.isProduction ? undefined : value.stack,
      };
    }
    const sanitized = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(key)) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = redactSensitive(val);
      }
    }
    return sanitized;
  }
  return value;
}

const redactFormat = format((info) => {
  const cleaned = redactSensitive(info);
  return Object.assign(info, cleaned);
});

const consoleFormat = env.isProduction
  ? format.combine(
      format.timestamp(),
      redactFormat(),
      format.errors({ stack: true }),
      format.json()
    )
  : format.combine(
      format.colorize(),
      format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
      redactFormat(),
      format.errors({ stack: true }),
      format.printf(({ timestamp, level, message, ...meta }) => {
        const metaKeys = Object.keys(meta).filter((k) => k !== 'service');
        const metaString = metaKeys.length > 0 ? ` ${JSON.stringify(meta)}` : '';
        return `[${timestamp}] ${level}: ${message}${metaString}`;
      })
    );

const logger = createLogger({
  level: env.isTest ? 'error' : env.logging.level,
  defaultMeta: { service: 'datingbot-backend' },
  transports: [
    new transports.Console({
      format: consoleFormat,
    }),
  ],
  exitOnError: false,
});

module.exports = {
  logger,
  redactSensitive,
};
