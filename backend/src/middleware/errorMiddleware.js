const logger = require('../utils/logger');

const errorMiddleware = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  let statusCode = error.statusCode || 500;
  let code = error.code || 'INTERNAL_ERROR';
  let message = error.message || 'Internal server error.';
  let details = error.details || null;

  if (error.type === 'entity.parse.failed') {
    statusCode = 400;
    code = 'INVALID_JSON';
    message = 'Malformed JSON request body.';
  }

  if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    statusCode = 409;
    code = 'DUPLICATE_RESOURCE';
    message = 'A record with the same unique value already exists.';
  }

  if (error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
    statusCode = 409;
    code = 'RELATED_RESOURCE_CONFLICT';
    message = 'This operation conflicts with a related record.';
  }

  if (
    error.code === 'SQLITE_CONSTRAINT_CHECK' ||
    error.code === 'SQLITE_CONSTRAINT_NOTNULL' ||
    error.code === 'SQLITE_CONSTRAINT'
  ) {
    statusCode = 400;
    code = 'CONSTRAINT_VIOLATION';
    message = 'A database constraint rejected the supplied values.';
  }

  if (statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} failed`, {
      message: error.message,
      stack: error.stack,
    });

    if (process.env.NODE_ENV === 'production') {
      message = 'Internal server error.';
      details = null;
    }
  }

  const response = {
    success: false,
    message,
    code,
  };

  if (details) {
    response.details = details;
  }

  return res.status(statusCode).json(response);
};

module.exports = errorMiddleware;
