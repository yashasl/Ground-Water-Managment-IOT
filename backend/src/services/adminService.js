const { query } = require('../config/db');
const userModel = require('../models/userModel');
const deviceModel = require('../models/deviceModel');
const penaltyModel = require('../models/penaltyModel');
const paymentModel = require('../models/paymentModel');
const allowanceModel = require('../models/allowanceModel');
const waterModel = require('../models/waterModel');
const AppError = require('../utils/AppError');

const getStats = async () => {
  const userStats = await query(
    `SELECT role, COUNT(*)::int AS count FROM users GROUP BY role`,
  );
  const deviceStats = await query(
    `SELECT connection_status, COUNT(*)::int AS count FROM devices GROUP BY connection_status`,
  );
  const penaltyStats = await query(
    `SELECT payment_status, SUM(penalty_amount)::numeric AS total_amount, COUNT(*)::int AS count FROM penalties GROUP BY payment_status`,
  );
  const readingStats = await query(
    `SELECT SUM(delta_litres)::numeric AS total_litres, COUNT(*)::int AS reading_count FROM water_readings`,
  );

  return {
    users: userStats.rows,
    devices: deviceStats.rows,
    penalties: penaltyStats.rows,
    readings: readingStats.rows[0],
  };
};

const listUsers = async ({
  search = '',
  role,
  accountStatus,
  limit = 50,
  offset = 0,
} = {}) => {
  return userModel.listUsers({ search, role, accountStatus, limit, offset });
};

const setAccountStatus = async (id, accountStatus) => {
  if (!['active', 'inactive', 'suspended'].includes(accountStatus)) {
    throw new AppError('Invalid account status.', 400, 'INVALID_ACCOUNT_STATUS');
  }
  const user = await userModel.setAccountStatus(id, accountStatus);
  if (!user) {
    throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
  }
  return user;
};

const listDevicesAdmin = async ({
  limit = 50,
  offset = 0,
  connectionStatus,
  search,
} = {}) => {
  return deviceModel.listDevicesAdmin({ limit, offset, connectionStatus, search });
};

const listAllowancesAdmin = async ({ userId, limit, offset } = {}) => {
  return allowanceModel.listAllowances({ userId, limit, offset });
};

const setAllowance = async (userId, {
  monthlyAllowanceLitres,
  penaltyRatePerLitre,
  warningThresholdPercent,
  effectiveMonth,
  effectiveYear,
}) => {
  const allowance = await allowanceModel.upsertAllowance({
    userId,
    monthlyAllowanceLitres,
    penaltyRatePerLitre,
    warningThresholdPercent,
    effectiveMonth,
    effectiveYear,
  });
  return allowance;
};

const listPenaltiesAdmin = async ({
  userId,
  status,
  billingYear,
  billingMonth,
  limit = 50,
  offset = 0,
} = {}) => {
  return penaltyModel.listPenaltiesAdmin({
    userId,
    status,
    billingYear,
    billingMonth,
    limit,
    offset,
  });
};

const listPaymentsAdmin = async ({
  userId,
  status,
  limit = 50,
  offset = 0,
} = {}) => {
  return paymentModel.listPaymentsAdmin({ userId, status, limit, offset });
};

const getReports = async ({ month, year } = {}) => {
  const now = new Date();
  const effectiveMonth = month ? Number(month) : now.getMonth() + 1;
  const effectiveYear = year ? Number(year) : now.getFullYear();
  const startDate = new Date(effectiveYear, effectiveMonth - 1, 1);
  const endDate = new Date(effectiveYear, effectiveMonth, 0);

  const consumption = await query(
    `SELECT SUM(delta_litres)::numeric AS total_litres, COUNT(*)::int AS reading_count FROM water_readings WHERE received_at >= $1 AND received_at <= $2`,
    [startDate.toISOString(), endDate.toISOString()],
  );
  const penalties = await query(
    `SELECT SUM(penalty_amount)::numeric AS total_penalty, COUNT(*)::int AS penalty_count FROM penalties WHERE billing_year = $1 AND billing_month = $2`,
    [effectiveYear, effectiveMonth],
  );
  const payments = await query(
    `SELECT SUM(amount)::numeric AS total_collected, COUNT(*)::int AS payment_count FROM payments WHERE payment_status = 'paid' AND created_at >= $1 AND created_at <= $2`,
    [startDate.toISOString(), endDate.toISOString()],
  );

  return {
    period: `${effectiveYear}-${String(effectiveMonth).padStart(2, '0')}`,
    consumption: consumption.rows[0],
    penalties: penalties.rows[0],
    payments: payments.rows[0],
  };
};

module.exports = {
  getStats,
  listUsers,
  setAccountStatus,
  listDevicesAdmin,
  listAllowancesAdmin,
  setAllowance,
  listPenaltiesAdmin,
  listPaymentsAdmin,
  getReports,
};
