const { query } = require('../config/db');
const { config } = require('../config/env');
const userModel = require('../models/userModel');
const deviceModel = require('../models/deviceModel');
const penaltyModel = require('../models/penaltyModel');
const paymentModel = require('../models/paymentModel');
const allowanceModel = require('../models/allowanceModel');
const waterModel = require('../models/waterModel');
const penaltyService = require('./penaltyService');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const AppError = require('../utils/AppError');

const formatDate = (value, options = {}) => {
  if (!value) {
    return 'Unknown';
  }
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  });
};

const usageStatus = (consumed, allowance) => {
  const percentage = Number(allowance) > 0 ? (Number(consumed) / Number(allowance)) * 100 : 0;
  if (percentage > 100) {
    return 'Exceeded';
  }
  if (percentage >= 90) {
    return 'Warning';
  }
  return 'Within limit';
};

const pumpLabel = (value) => {
  if (value === 'restricted') {
    return 'Restricted';
  }
  if (value === 'allowed') {
    return 'Allowed';
  }
  return 'Unknown';
};

const getStats = async () => {
  const userStats = await query(
    `SELECT role, COUNT(*) AS count FROM users GROUP BY role`,
  );
  const deviceStats = await query(
    `SELECT connection_status, COUNT(*) AS count FROM devices GROUP BY connection_status`,
  );
  const penaltyStats = await query(
    `SELECT payment_status, SUM(penalty_amount) AS total_amount, COUNT(*) AS count FROM penalties GROUP BY payment_status`,
  );
  const readingStats = await query(
    `SELECT SUM(delta_litres) AS total_litres, COUNT(*) AS reading_count FROM water_readings`,
  );

  return {
    users: userStats.rows,
    devices: deviceStats.rows,
    penalties: penaltyStats.rows,
    readings: readingStats.rows[0],
  };
};

const getHouseholds = async ({
  search = '',
  accountStatus,
  limit = 200,
  offset = 0,
} = {}) => {
  const conditions = ["u.role = 'user'"];
  const values = [];

  if (search) {
    values.push(`%${search}%`);
    conditions.push(
      `(u.name LIKE ?${values.length} OR u.email LIKE ?${values.length} OR d.device_identifier LIKE ?${values.length})`,
    );
  }

  if (accountStatus) {
    values.push(accountStatus);
    conditions.push(`u.account_status = ?${values.length}`);
  }

  values.push(limit, offset);
  const result = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.address, u.account_status, u.created_at,
            d.id AS device_db_id, d.device_identifier, d.device_name, d.connection_status,
            d.pump_state, d.last_seen, d.firmware_version, d.last_status, d.last_error,
            wa.monthly_allowance_litres, wa.penalty_rate_per_litre, wa.warning_threshold_percent,
            wa.effective_month, wa.effective_year,
            COALESCE(
              (SELECT SUM(wr.delta_litres)
               FROM water_readings wr
               WHERE wr.user_id = u.id
                 AND wr.received_at >= strftime('%Y-%m-01T00:00:00.000Z', 'now')),
              0
            ) AS consumed,
            COALESCE(
              (SELECT SUM(p.penalty_amount)
               FROM penalties p
               WHERE p.user_id = u.id AND p.payment_status = 'unpaid'),
              0
            ) AS penalty_amount,
            (SELECT COUNT(*)
             FROM penalties p
             WHERE p.user_id = u.id AND p.payment_status = 'unpaid') AS unpaid_count
     FROM users u
     LEFT JOIN devices d ON d.id = (
       SELECT d2.id FROM devices d2
       WHERE d2.user_id = u.id
       ORDER BY d2.created_at DESC
       LIMIT 1
     )
     LEFT JOIN water_allowances wa ON wa.id = (
       SELECT wa2.id FROM water_allowances wa2
       WHERE wa2.user_id = u.id
       ORDER BY
         (wa2.effective_year = CAST(strftime('%Y', 'now') AS INTEGER)
          AND wa2.effective_month = CAST(strftime('%m', 'now') AS INTEGER)) DESC,
         wa2.effective_year DESC,
         wa2.effective_month DESC
       LIMIT 1
     )
     WHERE ${conditions.join(' AND ')}
     ORDER BY u.created_at DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );

  return result.rows.map((row) => {
    const allowance = Number(row.monthly_allowance_litres || config.defaultMonthlyAllowanceLitres);
    const consumed = Number(row.consumed || 0);
    const percentage = allowance > 0 ? Math.round((consumed / allowance) * 100) : 0;
    const lastStatus = row.last_status || {};

    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone || '-',
      address: row.address || '-',
      accountStatus: row.account_status,
      account_status: row.account_status,
      joinedOn: formatDate(row.created_at, { hour: undefined, minute: undefined }),
      deviceDbId: row.device_db_id,
      deviceId: row.device_identifier || 'No device',
      deviceName: row.device_name || 'No device',
      deviceStatus: row.connection_status || 'offline',
      lastSeen: row.last_seen ? formatDate(row.last_seen) : 'Never',
      lastSeenAt: row.last_seen,
      firmware: row.firmware_version || lastStatus.firmware || 'Not reported',
      signal: lastStatus.signal ?? lastStatus.signalStrength ?? lastStatus.rssi ?? null,
      error: row.last_error || null,
      allowance,
      consumed,
      percentage,
      status: usageStatus(consumed, allowance),
      pump: pumpLabel(row.pump_state),
      pumpStatus: row.pump_state || 'unknown',
      penalty: Number(row.penalty_amount || 0),
      unpaidPenalties: Number(row.unpaid_count || 0),
      rate:
        row.penalty_rate_per_litre === null || row.penalty_rate_per_litre === undefined
          ? config.penaltyRatePerLitre
          : Number(row.penalty_rate_per_litre),
      warningThreshold:
        row.warning_threshold_percent === null || row.warning_threshold_percent === undefined
          ? 90
          : Number(row.warning_threshold_percent),
      allowanceEffectiveMonth: row.effective_month,
      allowanceEffectiveYear: row.effective_year,
    };
  });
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

const mapAdminDevice = (device) => {
  const lastStatus = device.last_status || {};
  return {
    id: device.device_identifier,
    dbId: device.id,
    name: device.device_name,
    household: device.household_name || 'Unassigned',
    householdId: device.user_id,
    status: device.connection_status,
    pump: pumpLabel(device.pump_state),
    pumpStatus: device.pump_state,
    signal: lastStatus.signal ?? lastStatus.signalStrength ?? lastStatus.rssi ?? null,
    lastSeen: device.last_seen ? formatDate(device.last_seen) : 'Never',
    lastSeenAt: device.last_seen,
    firmware: device.firmware_version || lastStatus.firmware || 'Not reported',
    installedOn: formatDate(device.created_at, { hour: undefined, minute: undefined }),
    error: device.last_error || null,
    ipAddress: lastStatus.ip || lastStatus.ipAddress || 'Not reported',
    uptime: lastStatus.uptime || 'Not reported',
  };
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
  if (!monthlyAllowanceLitres || Number(monthlyAllowanceLitres) <= 0) {
    throw new AppError('Monthly allowance must be positive.', 400, 'INVALID_ALLOWANCE');
  }

  const household = await userModel.findById(userId);
  if (!household || household.role !== 'user') {
    throw new AppError('Household user not found.', 404, 'USER_NOT_FOUND');
  }

  const now = new Date();
  const effectiveMonthValue = effectiveMonth || now.getMonth() + 1;
  const effectiveYearValue = effectiveYear || now.getFullYear();

  const allowance = await allowanceModel.upsertAllowance({
    userId,
    monthlyAllowanceLitres,
    penaltyRatePerLitre: penaltyRatePerLitre ?? config.penaltyRatePerLitre,
    warningThresholdPercent: warningThresholdPercent ?? 90,
    effectiveMonth: effectiveMonthValue,
    effectiveYear: effectiveYearValue,
  });

  const penalty = await penaltyService.recalculatePenaltyForPeriod({
    userId,
    allowanceId: allowance.id,
    billingMonth: effectiveMonthValue,
    billingYear: effectiveYearValue,
  });

  const pumpStatus = await pumpAuthorizationService.evaluateAfterPayment(userId);

  return { allowance, penalty, pumpStatus };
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

const mapAdminPenalty = (penalty) => {
  const month = Number(penalty.billing_month);
  const year = Number(penalty.billing_year);
  return {
    id: penalty.id,
    household: penalty.household_name || 'Household',
    householdId: penalty.user_id,
    householdEmail: penalty.household_email,
    period: `${year}-${String(month).padStart(2, '0')}`,
    billingMonth: month,
    billingYear: year,
    allowance: Number(penalty.allowed_litres || 0),
    consumed: Number(penalty.consumed_litres || 0),
    excess: Number(penalty.excess_litres || 0),
    rate: Number(penalty.penalty_rate || 0),
    amount: Number(penalty.penalty_amount || 0),
    status: penalty.payment_status,
    dueDate: new Date(year, month, 0).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    createdAt: penalty.created_at,
  };
};

const listPaymentsAdmin = async ({
  userId,
  status,
  limit = 50,
  offset = 0,
} = {}) => {
  return paymentModel.listPaymentsAdmin({ userId, status, limit, offset });
};

const mapPayment = (payment) => {
  const month = Number(payment.billing_month);
  const year = Number(payment.billing_year);
  return {
    id: payment.id,
    orderId: payment.razorpay_order_id,
    razorpayPaymentId: payment.razorpay_payment_id,
    household: payment.household_name || 'Household',
    householdId: payment.user_id,
    penaltyId: payment.penalty_id,
    period: month && year ? `${year}-${String(month).padStart(2, '0')}` : '-',
    amount: Number(payment.amount || 0),
    currency: payment.currency,
    status: payment.payment_status,
    paidOn: payment.paid_at ? formatDate(payment.paid_at) : '-',
    createdAt: payment.created_at,
    method: payment.razorpay_payment_id ? 'Razorpay' : 'Razorpay order',
    signatureVerified: payment.signature_verified,
  };
};

const getAdminStats = async (households = []) => {
  const [householdStats, deviceStats, consumption, penalties, payments] = await Promise.all([
    query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(
                CASE
                  WHEN created_at >= strftime('%Y-%m-01T00:00:00.000Z', 'now') THEN 1
                  ELSE 0
                END
              ), 0) AS new_this_month
       FROM users WHERE role = 'user'`,
    ),
    query(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN connection_status = 'online' THEN 1 ELSE 0 END), 0) AS online,
              COALESCE(SUM(CASE WHEN connection_status = 'offline' THEN 1 ELSE 0 END), 0) AS offline
       FROM devices`,
    ),
    query(
      `SELECT COALESCE(SUM(delta_litres), 0) AS total_litres
       FROM water_readings
       WHERE received_at >= strftime('%Y-%m-01T00:00:00.000Z', 'now')`,
    ),
    query(
      `SELECT
         COALESCE(SUM(CASE WHEN payment_status = 'unpaid' THEN penalty_amount ELSE 0 END), 0) AS outstanding,
         COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN penalty_amount ELSE 0 END), 0) AS collected,
         COALESCE(SUM(CASE WHEN payment_status = 'unpaid' THEN 1 ELSE 0 END), 0) AS unpaid_count
       FROM penalties`,
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0) AS this_month, COUNT(*) AS count
       FROM payments
       WHERE payment_status = 'paid'
         AND paid_at >= strftime('%Y-%m-01T00:00:00.000Z', 'now')`,
    ),
  ]);

  const totalHouseholds = householdStats.rows[0].total;
  const devices = deviceStats.rows[0];
  const totalConsumption = Number(consumption.rows[0].total_litres || 0);
  const outstandingPenalties = Number(penalties.rows[0].outstanding || 0);
  const collectedPenalties = Number(penalties.rows[0].collected || 0);
  const collectionBase = collectedPenalties + outstandingPenalties;
  const collectionRate = collectionBase > 0 ? Math.round((collectedPenalties / collectionBase) * 100) : 0;
  const allowancesExceeded = households.filter((row) => row.status === 'Exceeded').length;

  return {
    totalHouseholds,
    newHouseholds: householdStats.rows[0].new_this_month,
    totalDevices: devices.total,
    onlineDevices: devices.online,
    offlineDevices: devices.offline,
    activeDevices: devices.online,
    totalConsumption,
    outstandingPenalties,
    collectedPenalties,
    paymentsThisMonth: Number(payments.rows[0].this_month || 0),
    paymentsThisMonthCount: payments.rows[0].count,
    allowancesExceeded,
    collectionRate,
    averageConsumption: totalHouseholds > 0 ? Math.round(totalConsumption / totalHouseholds) : 0,
    unpaidPenalties: penalties.rows[0].unpaid_count,
  };
};

const getAdminDashboard = async () => {
  const [households, devicesResult, penaltiesResult, paymentsResult, dailyRows, monthlyRows] = await Promise.all([
    getHouseholds({ limit: 200 }),
    deviceModel.listDevicesAdmin({ limit: 200, offset: 0 }),
    penaltyModel.listPenaltiesAdmin({ limit: 10, offset: 0 }),
    paymentModel.listPaymentsAdmin({ limit: 5, offset: 0 }),
    waterModel.getNetworkDailyAggregates({ days: 14 }),
    waterModel.getNetworkMonthlyAggregates({ months: 6 }),
  ]);

  const stats = await getAdminStats(households);
  const devices = devicesResult.devices.map(mapAdminDevice);
  const payments = paymentsResult.payments.map(mapPayment);
  const dailyUsage = dailyRows.map((row) => ({
    date: row.date,
    label: new Date(row.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    litres: Number(row.litres || 0),
  }));
  const monthlyUsage = monthlyRows.map((row) => ({
    date: row.month_start,
    label: new Date(row.month_start).toLocaleDateString('en-IN', { month: 'short' }),
    litres: Number(row.litres || 0),
  }));

  const alerts = [];
  if (stats.offlineDevices > 0) {
    alerts.push({
      id: 'offline-devices',
      type: 'warning',
      title: `${stats.offlineDevices} device${stats.offlineDevices === 1 ? '' : 's'} offline`,
      message: 'Check device power, Wi-Fi, and MQTT connectivity. Last known readings remain available.',
    });
  }
  if (stats.allowancesExceeded > 0) {
    alerts.push({
      id: 'exceeded-allowances',
      type: 'danger',
      title: `${stats.allowancesExceeded} household${stats.allowancesExceeded === 1 ? '' : 's'} over allowance`,
      message: 'Pump access is restricted until the outstanding penalty is resolved.',
    });
  }
  if (stats.outstandingPenalties > 0) {
    alerts.push({
      id: 'outstanding-penalties',
      type: 'info',
      title: `${formatCurrencySafe(stats.outstandingPenalties)} in penalties outstanding`,
      message: `${stats.unpaidPenalties} unpaid penalty record${stats.unpaidPenalties === 1 ? '' : 's'} require follow-up.`,
    });
  }

  return {
    stats,
    dailyUsage,
    monthlyUsage,
    households,
    devices,
    alerts,
    payments,
    penalties: penaltiesResult.penalties.map(mapAdminPenalty),
  };
};

// Local formatting helper avoids a circular import with the frontend-only formatter.
const formatCurrencySafe = (value) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);

const getReports = async ({ month, year } = {}) => {
  const now = new Date();
  const effectiveMonth = month ? Number(month) : now.getMonth() + 1;
  const effectiveYear = year ? Number(year) : now.getFullYear();
  const startDate = new Date(effectiveYear, effectiveMonth - 1, 1);
  const endDate = new Date(effectiveYear, effectiveMonth, 0, 23, 59, 59, 999);

  const [consumption, penalties, payments, households, monthlyRows, deviceStats] = await Promise.all([
    query(
      `SELECT COALESCE(SUM(delta_litres), 0) AS total_litres, COUNT(*) AS reading_count
       FROM water_readings WHERE received_at >= ? AND received_at <= ?`,
      [startDate.toISOString(), endDate.toISOString()],
    ),
    query(
      `SELECT COALESCE(SUM(penalty_amount), 0) AS total_penalty,
              COALESCE(SUM(CASE WHEN payment_status = 'unpaid' THEN penalty_amount ELSE 0 END), 0) AS outstanding,
              COUNT(*) AS penalty_count
       FROM penalties WHERE billing_year = ? AND billing_month = ?`,
      [effectiveYear, effectiveMonth],
    ),
    query(
      `SELECT COALESCE(SUM(amount), 0) AS total_collected, COUNT(*) AS payment_count
       FROM payments WHERE payment_status = 'paid' AND paid_at >= ? AND paid_at <= ?`,
      [startDate.toISOString(), endDate.toISOString()],
    ),
    getHouseholds({ limit: 500 }),
    waterModel.getNetworkMonthlyAggregates({ months: 6 }),
    query(
      `SELECT connection_status, COUNT(*) AS count FROM devices GROUP BY connection_status`,
    ),
  ]);

  const totalConsumption = Number(consumption.rows[0].total_litres || 0);
  const deviceDistribution = { online: 0, offline: 0, unknown: 0 };
  deviceStats.rows.forEach((row) => {
    deviceDistribution[row.connection_status] = row.count;
  });
  const totalDevices = Object.values(deviceDistribution).reduce((sum, value) => sum + value, 0);
  const collected = Number(payments.rows[0].total_collected || 0);
  const outstanding = Number(penalties.rows[0].outstanding || 0);
  const collectionRate = collected + outstanding > 0 ? Math.round((collected / (collected + outstanding)) * 100) : 0;

  return {
    period: `${effectiveYear}-${String(effectiveMonth).padStart(2, '0')}`,
    summary: {
      totalConsumption,
      averageConsumption: households.length > 0 ? Math.round(totalConsumption / households.length) : 0,
      totalDevices,
      activeDevices: deviceDistribution.online,
      collectionRate,
      outstandingPenalties: outstanding,
      totalPenalties: Number(penalties.rows[0].total_penalty || 0),
      paymentsCollected: collected,
      paymentCount: payments.rows[0].payment_count,
      readingCount: consumption.rows[0].reading_count,
    },
    monthlyTrend: monthlyRows.map((row) => ({
      date: row.month_start,
      label: new Date(row.month_start).toLocaleDateString('en-IN', { month: 'short' }),
      litres: Number(row.litres || 0),
    })),
    topConsumers: households
      .slice()
      .sort((a, b) => b.consumed - a.consumed)
      .slice(0, 5)
      .map((row) => ({ label: row.name, litres: row.consumed })),
    statusDistribution: [
      { name: 'Online', value: deviceDistribution.online, color: '#16a34a' },
      { name: 'Offline', value: deviceDistribution.offline, color: '#dc2626' },
      { name: 'Unknown', value: deviceDistribution.unknown, color: '#94a3b8' },
    ],
    collection: [
      { name: 'Collected', value: collected, color: '#16a34a' },
      { name: 'Outstanding', value: outstanding, color: '#dc2626' },
    ],
  };
};

module.exports = {
  getStats,
  getHouseholds,
  listUsers,
  setAccountStatus,
  listDevicesAdmin,
  mapAdminDevice,
  listAllowancesAdmin,
  setAllowance,
  listPenaltiesAdmin,
  mapAdminPenalty,
  listPaymentsAdmin,
  mapPayment,
  getAdminStats,
  getAdminDashboard,
  getReports,
};
