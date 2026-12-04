const dashboardService = require('../services/dashboardService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const getUserDashboard = asyncHandler(async (req, res) => {
  const dashboard = await dashboardService.getUserDashboard(req.user.id);
  return sendSuccess(res, { message: 'User dashboard.', data: dashboard });
});

module.exports = {
  getUserDashboard,
};
