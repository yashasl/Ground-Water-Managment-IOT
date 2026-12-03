const AppError = require('../utils/AppError');

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return next(new AppError('Administrator access is required.', 403, 'ADMIN_REQUIRED'));
  }

  return next();
};

module.exports = requireAdmin;
