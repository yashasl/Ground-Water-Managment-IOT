const penaltyModel = require('../models/penaltyModel');
const allowanceModel = require('../models/allowanceModel');
const waterModel = require('../models/waterModel');
const { calculatePenalty } = require('../utils/calculatePenalty');
const AppError = require('../utils/AppError');

const generatePenaltyForPeriod = async ({
  userId,
  allowanceId,
  billingMonth,
  billingYear,
}) => {
  const allowance = await allowanceModel.getAllowance(userId, {
    month: billingMonth,
    year: billingYear,
  });

  if (!allowance) {
    throw new AppError('Allowance not found for billing period.', 404, 'ALLOWANCE_NOT_FOUND');
  }

  const startDate = new Date(billingYear, billingMonth - 1, 1);
  const endDate = new Date(billingYear, billingMonth, 0);

  const readings = await waterModel.getReadingsByUser(userId, {
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
  });

  const consumed = readings.reduce((sum, reading) => sum + Number(reading.delta_litres || 0), 0);
  const { excess, penaltyAmount } = calculatePenalty({
    consumed,
    allowance: allowance.monthly_allowance_litres,
    rate: allowance.penalty_rate_per_litre,
  });

  const existing = await penaltyModel.getPenaltyByUserPeriod(userId, billingYear, billingMonth);
  if (existing) {
    return existing;
  }

  return penaltyModel.createPenalty({
    userId,
    allowanceId: allowance.id,
    billingMonth,
    billingYear,
    allowedLitres: allowance.monthly_allowance_litres,
    consumedLitres: consumed,
    excessLitres: excess,
    penaltyRate: allowance.penalty_rate_per_litre,
    penaltyAmount,
  });
};

const listPenalties = async (userId, { status, limit, offset } = {}) => {
  return penaltyModel.getPenaltiesByUser(userId, { status, limit, offset });
};

const getPenalty = async (id) => {
  const penalty = await penaltyModel.getPenaltyById(id);
  if (!penalty) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  return penalty;
};

const markPenaltyPaid = async (id) => {
  const penalty = await penaltyModel.markPenaltyPaid(id);
  if (!penalty) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  return penalty;
};

const markPenaltyWaived = async (id) => {
  const penalty = await penaltyModel.markPenaltyWaived(id);
  if (!penalty) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  return penalty;
};

module.exports = {
  generatePenaltyForPeriod,
  listPenalties,
  getPenalty,
  markPenaltyPaid,
  markPenaltyWaived,
};
