'use strict';

const { env } = require('../config/env');
const { logger } = require('../config/logger');
const { AppError } = require('../utils/AppError');

function normalizeError(err) {
  if (err instanceof AppError) {
    return err;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError' && err.errors) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return new AppError('Database validation failed', 400, 'VALIDATION_ERROR', details);
  }

  // Mongoose cast error (invalid ObjectId, etc.)
  if (err.name === 'CastError') {
    return new AppError(`Invalid value for ${err.path}`, 400, 'INVALID_ID');
  }

  // MongoDB duplicate key error
  if (err.code === 11000) {
    const fields = err.keyPattern ? Object.keys(err.keyPattern) : [];
    return new AppError(
      `Duplicate value for field(s): ${fields.join(', ') || 'unique field'}`,
      409,
      'DUPLICATE_KEY',
      fields
    );
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    return new AppError('Invalid authentication token', 401, 'INVALID_TOKEN');
  }
  if (err.name === 'TokenExpiredError') {
    return new AppError('Authentication token expired', 401, 'TOKEN_EXPIRED');
  }

  // Malformed JSON body
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return new AppError('Invalid JSON request payload', 400, 'INVALID_JSON');
  }

  return new AppError(
    env.isProduction ? 'Internal server error' : err.message || 'Internal server error',
    err.statusCode || 500,
    err.code || 'INTERNAL_ERROR'
  );
}

function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);

  const logMeta = {
    requestId: req.id,
    method: req.method,
    path: req.originalUrl,
    statusCode: normalized.statusCode,
    code: normalized.code,
  };

  if (normalized.statusCode >= 500) {
    logger.error(err.message || 'Unhandled server error', {
      ...logMeta,
      stack: err.stack,
    });
  } else {
    logger.warn(normalized.message, logMeta);
  }

  const payload = {
    success: false,
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details ? { details: normalized.details } : {}),
      ...(!env.isProduction && err.stack ? { stack: err.stack } : {}),
    },
    requestId: req.id,
  };

  res.status(normalized.statusCode).json(payload);
}

module.exports = errorHandler;
