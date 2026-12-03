const allowanceModel = require('../models/allowanceModel');

const setAllowance = async ({
  userId,
  monthlyAllowanceLitres,
  penaltyRatePerLitre,
  warningThresholdPercent,
  effectiveMonth,
  effectiveYear,
}) => {
  return allowanceModel.upsertAllowance({
    userId,
    monthlyAllowanceLitres,
    penaltyRatePerLitre,
    warningThresholdPercent,
    effectiveMonth,
    effectiveYear,
  });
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
