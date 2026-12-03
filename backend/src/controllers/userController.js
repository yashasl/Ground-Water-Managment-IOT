const userService = require('../services/userService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const getProfile = asyncHandler(async (req, res) => {
  const user = await userService.getProfile(req.user.id);

  return sendSuccess(res, {
    message: 'Profile retrieved.',
    data: { user },
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(req.user.id, req.body);

  return sendSuccess(res, {
    message: 'Profile updated.',
    data: { user },
  });
});

module.exports = {
  getProfile,
  updateProfile,
};
