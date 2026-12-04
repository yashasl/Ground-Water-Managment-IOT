const allowanceService = require('../services/allowanceService');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

const listAllowances = asyncHandler(async (req, res) => {
  const result = await allowanceService.listAllowances({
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

const getCurrentAllowance = asyncHandler(async (req, res) => {
  if (!req.query.user_id) {
    throw new AppError('The user_id query parameter is required.', 400, 'USER_ID_REQUIRED');
  }

  const allowance = await allowanceService.getCurrentAllowance(req.query.user_id, {
    month: req.query.month,
    year: req.query.year,
  });
  return sendSuccess(res, { message: 'Current allowance.', data: { allowance } });
});

const setAllowance = asyncHandler(async (req, res) => {
  const result = await allowanceService.setAllowance({
    userId: req.params.userId,
    monthlyAllowanceLitres: req.body.monthly_allowance_litres,
    penaltyRatePerLitre: req.body.penalty_rate_per_litre,
    warningThresholdPercent: req.body.warning_threshold_percent,
    effectiveMonth: req.body.effective_month,
    effectiveYear: req.body.effective_year,
  });
  return sendSuccess(res, { message: 'Allowance updated.', data: result });
});

module.exports = {
  listAllowances,
  getCurrentAllowance,
  setAllowance,
};
