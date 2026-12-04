const waterService = require('./waterService');
const deviceService = require('./deviceService');
const paymentService = require('./paymentService');
const pumpAuthorizationService = require('./pumpAuthorizationService');

const formatDateTime = (value) => {
  if (!value) {
    return 'Unknown';
  }
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const dateKey = (value) => String(value).slice(0, 10);

const fillLastDays = (rows, days = 14) => {
  const byDate = new Map(rows.map((row) => [dateKey(row.date), row]));
  const output = [];
  const today = new Date();

  for (let index = days - 1; index >= 0; index -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - index);
    const key = date.toISOString().slice(0, 10);
    const row = byDate.get(key);
    output.push({
      date: key,
      label: date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      litres: Number(row?.litres || 0),
    });
  }

  return output;
};

const buildAlerts = ({ currentUsage, device, outstandingPenalty, paymentSummary }) => {
  const alerts = [];

  if (!device.linked) {
    alerts.push({
      id: 'device-unlinked',
      type: 'info',
      title: 'No device linked',
      message: 'Ask an administrator to register and link a meter to your household before readings can arrive.',
    });
    return alerts;
  }

  if (device.status !== 'online') {
    alerts.push({
      id: 'device-offline',
      type: 'warning',
      title: 'Device is offline',
      message: `The last heartbeat was ${device.lastSeen}. Check power and Wi-Fi connectivity.`,
    });
  }

  if (currentUsage.percentage >= 100) {
    alerts.push({
      id: 'allowance-exceeded',
      type: 'danger',
      title: `Allowance exceeded by ${currentUsage.excess} L`,
      message: 'Pump access remains restricted while an unpaid penalty exists.',
    });
  } else if (currentUsage.percentage >= 90) {
    alerts.push({
      id: 'allowance-warning',
      type: 'warning',
      title: 'Approaching your allowance',
      message: `${currentUsage.percentage}% of the cycle allowance has been consumed.`,
    });
  }

  if (outstandingPenalty?.amount > 0) {
    alerts.push({
      id: 'penalty-due',
      type: 'danger',
      title: `Penalty payment due: ${new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(outstandingPenalty.amount)}`,
      message: 'Pay the outstanding penalty to re-check pump authorization.',
    });
  } else if (paymentSummary?.totalPaid > 0) {
    alerts.push({
      id: 'payments-clear',
      type: 'success',
      title: 'No outstanding penalty',
      message: 'Your verified payments do not leave an outstanding balance.',
    });
  }

  return alerts;
};

const getUserDashboard = async (userId) => {
  const now = new Date();
  const [currentUsage, history, device, outstandingPenalty, paymentSummary, pump] = await Promise.all([
    waterService.getSummary(userId, {
      month: now.getMonth() + 1,
      year: now.getFullYear(),
    }),
    waterService.getHistory(userId, { limit: 100 }),
    deviceService.getDeviceStatusForUser(userId),
    paymentService.getOutstandingPenalty(userId),
    paymentService.getPaymentSummary(userId),
    pumpAuthorizationService.getPumpStatusForUser(userId),
  ]);

  const deviceById = new Map();
  (device.devices || []).forEach((entry) => {
    deviceById.set(entry.id, entry.deviceId);
  });

  const recentReadings = (history.readings || []).map((reading) => ({
    id: reading.id,
    recordedAt: formatDateTime(reading.received_at),
    deviceId: deviceById.get(reading.device_id) || device.deviceId || 'Unknown device',
    litres: Number(reading.delta_litres || 0),
    eventId: reading.event_id,
    status: 'verified',
  }));

  const primaryDevice = {
    linked: Boolean(device.linked),
    id: device.id || null,
    deviceId: device.deviceId || null,
    name: device.name || 'No device linked',
    household: device.household || 'Household',
    status: device.status || 'offline',
    pumpStatus: pump.status,
    lastSeen: device.lastSeen || 'Never',
    lastSeenAt: device.lastSeenAt || null,
    signal: device.signal ?? null,
    firmware: device.firmware || 'Not reported',
    ipAddress: device.ipAddress || 'Not reported',
    uptime: device.uptime ?? 'Not reported',
    readingsToday: Number(device.readingsToday || 0),
    flowRate: device.flowRate ?? null,
    error: device.error || null,
    activity: device.activity || [],
  };

  const dailyRows = (history.dailyUsage || []).map((row) => ({
    date: row.date,
    litres: row.litres,
  }));

  const outstanding = outstandingPenalty || {
    id: null,
    penaltyId: null,
    period: currentUsage.period,
    cycleLabel: currentUsage.cycleLabel,
    allowance: currentUsage.allowance,
    consumed: currentUsage.consumed,
    excess: currentUsage.excess,
    rate: 0,
    amount: 0,
    status: 'not due',
    dueDate: 'No penalty due',
    generatedOn: null,
  };

  return {
    currentUsage: {
      ...currentUsage,
      updatedAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    },
    dailyUsage: fillLastDays(dailyRows, 14),
    weeklyUsage: history.weeklyUsage || [],
    monthlyUsage: history.monthlyUsage || [],
    recentReadings,
    outstandingPenalty: outstanding,
    device: primaryDevice,
    paymentSummary,
    pump,
    alerts: buildAlerts({
      currentUsage,
      device: primaryDevice,
      outstandingPenalty: outstanding,
      paymentSummary,
    }),
  };
};

module.exports = {
  getUserDashboard,
  fillLastDays,
  buildAlerts,
};
