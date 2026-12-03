const jwt = require('jsonwebtoken');
const { config } = require('../config/env');
const userModel = require('../models/userModel');
const AppError = require('../utils/AppError');

const TOKEN_ISSUER = 'groundwater-management-system';

const authenticate = async (req, res, next) => {
  try {
    const authorization = req.get('authorization') || '';
    const [scheme, token] = authorization.split(' ');

    if (scheme !== 'Bearer' || !token) {
      throw new AppError('Authentication required.', 401, 'AUTH_REQUIRED');
    }

    let payload;

    try {
      payload = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
        issuer: TOKEN_ISSUER,
      });
    } catch (error) {
      const message = error.name === 'TokenExpiredError'
        ? 'Your session has expired. Please sign in again.'
        : 'Invalid authentication token.';
      throw new AppError(message, 401, 'INVALID_TOKEN');
    }

    const user = await userModel.findById(payload.sub);

    if (!user) {
      throw new AppError('User account not found.', 401, 'USER_NOT_FOUND');
    }

    if (user.account_status !== 'active') {
      throw new AppError('This account is not active. Contact an administrator.', 403, 'ACCOUNT_INACTIVE');
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = authenticate;
