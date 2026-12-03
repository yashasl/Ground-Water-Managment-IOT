const AppError = require('../utils/AppError');

const notFound = (req, res, next) => {
  return next(
    new AppError(`Route ${req.method} ${req.originalUrl} was not found.`, 404, 'ROUTE_NOT_FOUND'),
  );
};

module.exports = notFound;
