const formatDateTime = (value) => {
  if (!value) {
    return 'Unknown';
  }

  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatDate = (value) => {
  if (!value) {
    return 'Unknown';
  }

  return new Date(value).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const dayLabel = (value) =>
  new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

export const mapUser = (user = {}) => ({
  ...user,
  accountStatus: user.accountStatus ?? user.account_status ?? 'active',
  joinedOn: user.joinedOn ?? user.created_at ?? null,
  householdId: user.householdId ?? user.household_id ?? null,
  householdName: user.householdName ?? user.household_name ?? null,
});

export const mapReading = (reading = {}) => ({
  id: reading.id,
  recordedAt: reading.recordedAt || formatDateTime(reading.received_at || reading.device_timestamp),
  deviceId: reading.deviceId || reading.device_identifier || reading.device_id,
  litres: Number(reading.litres ?? reading.delta_litres ?? 0),
  eventId: reading.eventId || reading.event_id,
  status: reading.status || 'verified',
});

export const mapPayment = (payment = {}) => {
  const month = Number(payment.billingMonth ?? payment.billing_month);
  const year = Number(payment.billingYear ?? payment.billing_year);
  const period = payment.period || (month && year ? `${year}-${String(month).padStart(2, '0')}` : '-');
  const status = payment.status || payment.payment_status || 'created';

  return {
    id: payment.id,
    orderId: payment.orderId || payment.razorpay_order_id || '-',
    razorpayPaymentId: payment.razorpayPaymentId || payment.razorpay_payment_id || null,
    penaltyId: payment.penaltyId || payment.penalty_id,
    household: payment.household || null,
    householdId: payment.householdId || payment.user_id || null,
    period,
    amount: Number(payment.amount || 0),
    currency: payment.currency || 'INR',
    status,
    paidOn: payment.paidOn || (payment.paid_at ? formatDateTime(payment.paid_at) : '-'),
    createdAt: payment.createdAt || payment.created_at,
    method: payment.method || (payment.razorpay_payment_id ? 'Razorpay' : 'Razorpay order'),
  };
};

export const mapPenalty = (penalty = {}) => {
  if (!penalty) {
    return null;
  }

  const month = Number(penalty.billingMonth ?? penalty.billing_month);
  const year = Number(penalty.billingYear ?? penalty.billing_year);
  const period =
    penalty.period || (month && year ? `${year}-${String(month).padStart(2, '0')}` : penalty.cycleLabel || '-');
  const allowance = Number(penalty.allowance ?? penalty.allowedLitres ?? penalty.allowed_litres ?? 0);
  const consumed = Number(penalty.consumed ?? penalty.consumedLitres ?? penalty.consumed_litres ?? 0);
  const excess = Number(penalty.excess ?? penalty.excessLitres ?? penalty.excess_litres ?? 0);
  const rate = Number(penalty.rate ?? penalty.penalty_rate ?? 0);

  return {
    id: penalty.id,
    penaltyId: penalty.penaltyId || penalty.id,
    household: penalty.household || null,
    householdId: penalty.householdId || penalty.user_id || null,
    period,
    cycleLabel: penalty.cycleLabel || period,
    allowance,
    consumed,
    excess,
    rate,
    amount: Number(penalty.amount ?? penalty.penalty_amount ?? 0),
    status: penalty.status || penalty.payment_status || 'unpaid',
    dueDate:
      penalty.dueDate ||
      (month && year
        ? new Date(year, month, 0).toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : 'No due date'),
    generatedOn:
      penalty.generatedOn ||
      (penalty.createdAt || penalty.created_at ? formatDate(penalty.createdAt || penalty.created_at) : 'Unknown'),
    createdAt: penalty.createdAt || penalty.created_at,
  };
};

export const mapWaterHistory = (history = {}) => ({
  readings: (history.readings || []).map(mapReading),
  dailyUsage: (history.dailyUsage || []).map((row) => ({
    ...row,
    label: row.label || dayLabel(row.date),
    litres: Number(row.litres || 0),
  })),
  weeklyUsage: (history.weeklyUsage || []).map((row) => ({
    ...row,
    label: row.label || `Week of ${dayLabel(row.date)}`,
    litres: Number(row.litres || 0),
  })),
  monthlyUsage: (history.monthlyUsage || []).map((row) => ({
    ...row,
    label:
      row.label ||
      new Date(row.date).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
    litres: Number(row.litres || 0),
  })),
  currentUsage: history.currentUsage || null,
});

export const mapDevice = (device = {}) => ({
  ...device,
  status: device.status || device.connection_status || 'offline',
  pumpStatus: device.pumpStatus || device.pump_state || 'unknown',
  lastSeen: device.lastSeen || (device.last_seen ? formatDateTime(device.last_seen) : 'Never'),
  readingsToday: Number(device.readingsToday || 0),
  activity: device.activity || [],
});

export { formatDate, formatDateTime };
