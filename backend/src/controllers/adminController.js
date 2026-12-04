const adminService = require('../services/adminService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');

const getDashboard = asyncHandler(async (req, res) => {
  const dashboard = await adminService.getAdminDashboard();
  return sendSuccess(res, { message: 'Admin dashboard.', data: dashboard });
});

const listHouseholds = asyncHandler(async (req, res) => {
  const households = await adminService.getHouseholds({
    search: req.query.search,
    accountStatus: req.query.account_status,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, { message: 'Households.', data: { households } });
});

const listUsers = asyncHandler(async (req, res) => {
  const result = await adminService.listUsers({
    search: req.query.search,
    role: req.query.role,
    accountStatus: req.query.account_status,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, {
    message: 'Users.',
    data: {
      users: result.users,
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    },
  });
});

const setAccountStatus = asyncHandler(async (req, res) => {
  const user = await adminService.setAccountStatus(req.params.userId, req.body.account_status);
  return sendSuccess(res, { message: 'Account status updated.', data: { user } });
});

const listDevicesAdmin = asyncHandler(async (req, res) => {
  const result = await adminService.listDevicesAdmin({
    limit: req.query.limit,
    offset: req.query.offset,
    connectionStatus: req.query.connection_status,
    search: req.query.search,
  });
  return sendSuccess(res, {
    message: 'Devices.',
    data: {
      devices: result.devices.map(adminService.mapAdminDevice),
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    },
  });
});

const listAllowancesAdmin = asyncHandler(async (req, res) => {
  const result = await adminService.listAllowancesAdmin({
    userId: req.query.user_id,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, {
    message: 'Allowances.',
    data: {
      allowances: result.allowances,
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    },
  });
});

const setAllowance = asyncHandler(async (req, res) => {
  const result = await adminService.setAllowance(req.params.userId, {
    monthlyAllowanceLitres: req.body.monthly_allowance_litres,
    penaltyRatePerLitre: req.body.penalty_rate_per_litre,
    warningThresholdPercent: req.body.warning_threshold_percent,
    effectiveMonth: req.body.effective_month,
    effectiveYear: req.body.effective_year,
  });
  return sendSuccess(res, { message: 'Allowance updated.', data: result });
});

const listPenaltiesAdmin = asyncHandler(async (req, res) => {
  const result = await adminService.listPenaltiesAdmin({
    userId: req.query.user_id,
    status: req.query.status,
    billingYear: req.query.billing_year,
    billingMonth: req.query.billing_month,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, {
    message: 'Penalties.',
    data: {
      penalties: result.penalties.map(adminService.mapAdminPenalty),
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    },
  });
});

const listPaymentsAdmin = asyncHandler(async (req, res) => {
  const result = await adminService.listPaymentsAdmin({
    userId: req.query.user_id,
    status: req.query.status,
    limit: req.query.limit,
    offset: req.query.offset,
  });
  return sendSuccess(res, {
    message: 'Payments.',
    data: {
      payments: result.payments.map(adminService.mapPayment),
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    },
  });
});

const getReports = asyncHandler(async (req, res) => {
  const report = await adminService.getReports({
    month: req.query.month,
    year: req.query.year,
  });
  return sendSuccess(res, { message: 'Report.', data: { report } });
});

module.exports = {
  getDashboard,
  listHouseholds,
  listUsers,
  setAccountStatus,
  listDevicesAdmin,
  listAllowancesAdmin,
  setAllowance,
  listPenaltiesAdmin,
  listPaymentsAdmin,
  getReports,
};
