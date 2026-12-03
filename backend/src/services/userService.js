const userModel = require('../models/userModel');
const AppError = require('../utils/AppError');

const getProfile = async (userId) => {
  const user = await userModel.findById(userId);

  if (!user) {
    throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
  }

  return user;
};

const updateProfile = async (userId, payload) => {
  const user = await userModel.updateProfile(userId, payload);

  if (!user) {
    throw new AppError('User profile not found.', 404, 'USER_NOT_FOUND');
  }

  return user;
};

module.exports = {
  getProfile,
  updateProfile,
};
