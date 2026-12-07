const penaltyModel = require('../models/penaltyModel');
const allowanceModel = require('../models/allowanceModel');
const waterModel = require('../models/waterModel');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const { calculatePenalty } = require('../utils/calculatePenalty');
const AppError = require('../utils/AppError');
const realtimeService = require('./realtimeService');


const recalculatePenaltyForPeriod = async ({
  userId,
  billingMonth,
  billingYear,
  allowanceId,
  client,
}) => {
  const allowance = await allowanceModel.getAllowance(
    userId,
    { month: billingMonth, year: billingYear },
    { client },
  );

  if (!allowance) {
    return null;
  }

  const startDate = new Date(billingYear, billingMonth - 1, 1);
  const endDate = new Date(billingYear, billingMonth, 0, 23, 59, 59, 999);

  const readings = await waterModel.getReadingsByUser(userId, {
    limit: 100000,
    offset: 0,
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    client,
  });

  const consumed = readings.reduce((sum, reading) => sum + Number(reading.delta_litres || 0), 0);
  const { excess, penaltyAmount } = calculatePenalty({
    consumed,
    allowance: allowance.monthly_allowance_litres,
    rate: allowance.penalty_rate_per_litre,
  });

  const existing = await penaltyModel.getPenaltyByUserPeriod(
    userId,
    billingYear,
    billingMonth,
    { client },
  );
  if (existing) {
    if (existing.payment_status === 'paid' || existing.payment_status === 'waived') {
      return existing;
    }

    if (excess <= 0) {
      return penaltyModel.markPenaltyWaived(existing.id, { client });
    }

    return penaltyModel.updatePenaltyAmounts(
      existing.id,
      {
        allowedLitres: allowance.monthly_allowance_litres,
        consumedLitres: consumed,
        excessLitres: excess,
        penaltyRate: allowance.penalty_rate_per_litre,
        penaltyAmount,
      },
      { client },
    );
  }

  if (excess <= 0) {
    return null;
  }

  return penaltyModel.createPenalty(
    {
      userId,
      allowanceId: allowanceId || allowance.id,
      billingMonth,
      billingYear,
      allowedLitres: allowance.monthly_allowance_litres,
      consumedLitres: consumed,
      excessLitres: excess,
      penaltyRate: allowance.penalty_rate_per_litre,
      penaltyAmount,
    },
    { client },
  );
};

const generatePenaltyForPeriod = async ({ userId, allowanceId, billingMonth, billingYear }) => {
  const allowance = await allowanceModel.getAllowance(userId, {
    month: billingMonth,
    year: billingYear,
  });

  if (!allowance) {
    throw new AppError('Allowance not found for billing period.', 404, 'ALLOWANCE_NOT_FOUND');
  }

  const penalty = await recalculatePenaltyForPeriod({
    userId,
    allowanceId: allowanceId || allowance.id,
    billingMonth,
    billingYear,
  });

  if (!penalty) {
    throw new AppError('No excess usage for the billing period.', 400, 'NO_PENALTY_DUE');
  }

  return penalty;
};

const listPenalties = async (userId, { status, limit, offset } = {}) => {
  return penaltyModel.getPenaltiesByUser(userId, { status, limit, offset });
};

const getPenalty = async (id, { userId, isAdmin = false } = {}) => {
  const penalty = await penaltyModel.getPenaltyById(id);
  if (!penalty) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  if (!isAdmin && userId && penalty.user_id !== userId) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  return penalty;
};

const markPenaltyPaid = async (id) => {
  const existing = await penaltyModel.getPenaltyById(id);
  if (!existing) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  if (existing.payment_status !== 'unpaid') {
    throw new AppError(`Penalty is already ${existing.payment_status}.`, 409, 'PENALTY_NOT_UNPAID');
  }

  const penalty = await penaltyModel.markPenaltyPaid(id);
  if (!penalty) {
    throw new AppError('Penalty state changed; refresh and try again.', 409, 'PENALTY_UPDATE_FAILED');
  }
  await pumpAuthorizationService.evaluateAfterPayment(penalty.user_id);
  realtimeService.notifyUser(penalty.user_id, 'payment');
  return penalty;
};

const markPenaltyWaived = async (id) => {
  const existing = await penaltyModel.getPenaltyById(id);
  if (!existing) {
    throw new AppError('Penalty not found.', 404, 'PENALTY_NOT_FOUND');
  }
  if (existing.payment_status !== 'unpaid') {
    throw new AppError(`Penalty is already ${existing.payment_status}.`, 409, 'PENALTY_NOT_UNPAID');
  }

  const penalty = await penaltyModel.markPenaltyWaived(id);
  if (!penalty) {
    throw new AppError('Penalty state changed; refresh and try again.', 409, 'PENALTY_UPDATE_FAILED');
  }
  await pumpAuthorizationService.evaluateAfterPayment(penalty.user_id);
  realtimeService.notifyUser(penalty.user_id, 'payment');
  return penalty;
};

module.exports = {
  recalculatePenaltyForPeriod,
  generatePenaltyForPeriod,
  listPenalties,
  getPenalty,
  markPenaltyPaid,
  markPenaltyWaived,
};
