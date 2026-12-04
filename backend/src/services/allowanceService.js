const allowanceModel = require('../models/allowanceModel');
const userModel = require('../models/userModel');
const penaltyService = require('./penaltyService');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const { config } = require('../config/env');
const AppError = require('../utils/AppError');

const setAllowance = async ({
  userId,
  monthlyAllowanceLitres,
  penaltyRatePerLitre,
  warningThresholdPercent,
  effectiveMonth,
  effectiveYear,
}) => {
  const household = await userModel.findById(userId);
  if (!household || household.role !== 'user') {
    throw new AppError('Household user not found.', 404, 'USER_NOT_FOUND');
  }

  const now = new Date();
  const month = effectiveMonth || now.getMonth() + 1;
  const year = effectiveYear || now.getFullYear();

  const allowance = await allowanceModel.upsertAllowance({
    userId,
    monthlyAllowanceLitres,
    penaltyRatePerLitre: penaltyRatePerLitre ?? config.penaltyRatePerLitre,
    warningThresholdPercent: warningThresholdPercent ?? 90,
    effectiveMonth: month,
    effectiveYear: year,
  });

  const penalty = await penaltyService.recalculatePenaltyForPeriod({
    userId,
    allowanceId: allowance.id,
    billingMonth: month,
    billingYear: year,
  });
  const pumpStatus = await pumpAuthorizationService.evaluateAfterPayment(userId);

  return { allowance, penalty, pumpStatus };
};

const getCurrentAllowance = async (userId, { month, year } = {}) => {
  return allowanceModel.getAllowance(userId, { month, year });
};

const listAllowances = async ({ userId, limit, offset } = {}) => {
  return allowanceModel.listAllowances({ userId, limit, offset });
};

module.exports = {
  setAllowance,
  getCurrentAllowance,
  listAllowances,
};
