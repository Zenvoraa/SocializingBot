'use strict';

const morgan = require('morgan');
const { v4: uuidv4 } = require('uuid');
const { logger } = require('../config/logger');
const { env } = require('../config/env');

function attachRequestId(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  req.id = typeof incomingId === 'string' && incomingId.trim() ? incomingId.trim() : uuidv4();
  res.setHeader('X-Request-Id', req.id);
  next();
}

const httpLogger = morgan(
  env.isProduction ? 'combined' : ':method :url :status :res[content-length] - :response-time ms',
  {
    skip: () => env.isTest,
    stream: {
      write: (message) => {
        logger.http(message.trim());
      },
    },
  }
);

module.exports = {
  attachRequestId,
  httpLogger,
};
