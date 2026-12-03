const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { config } = require('../config/env');
const userModel = require('../models/userModel');
const AppError = require('../utils/AppError');

const TOKEN_ISSUER = 'groundwater-management-system';

const signToken = (user) => {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
    },
    config.jwtSecret,
    {
      expiresIn: config.jwtExpiresIn,
      issuer: TOKEN_ISSUER,
    },
  );
};

const toAuthPayload = (user) => ({
  user,
  token: signToken(user),
});

const register = async ({ name, email, password, phone, address }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingUser = await userModel.findByEmailWithPassword(normalizedEmail);

  if (existingUser) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_IN_USE');
  }

  const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
  const user = await userModel.createUser({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    phone: phone?.trim() || null,
    address: address?.trim() || null,
    role: 'user',
    accountStatus: 'active',
  });

  return toAuthPayload(user);
};

const login = async ({ email, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const storedUser = await userModel.findByEmailWithPassword(normalizedEmail);

  if (!storedUser) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  const passwordMatches = await bcrypt.compare(password, storedUser.password_hash);

  if (!passwordMatches) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }

  if (storedUser.account_status !== 'active') {
    throw new AppError('This account is not active. Contact an administrator.', 403, 'ACCOUNT_INACTIVE');
  }

  const { password_hash: _passwordHash, ...user } = storedUser;
  return toAuthPayload(user);
};

const getProfile = async (userId) => {
  const user = await userModel.findById(userId);

  if (!user) {
    throw new AppError('User account not found.', 404, 'USER_NOT_FOUND');
  }

  if (user.account_status !== 'active') {
    throw new AppError('This account is not active. Contact an administrator.', 403, 'ACCOUNT_INACTIVE');
  }

  return user;
};

module.exports = {
  register,
  login,
  getProfile,
};
