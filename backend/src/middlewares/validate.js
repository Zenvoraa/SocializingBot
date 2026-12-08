'use strict';

const { ValidationError } = require('../utils/AppError');

function validate(schema, target = 'body') {
  return function validateRequest(req, _res, next) {
    const data = req[target];
    const { value, error } = schema.validate(data, {
      abortEarly: false,
      stripUnknown: true,
      convert: true,
    });

    if (error) {
      const details = error.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message.replace(/"/g, ''),
      }));
      return next(new ValidationError('Request validation failed', details));
    }

    req[target] = value;
    return next();
  };
}

module.exports = validate;
