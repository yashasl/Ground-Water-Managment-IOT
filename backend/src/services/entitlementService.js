const waterModel = require('../models/waterModel');
const waterPurchaseModel = require('../models/waterPurchaseModel');
const { config } = require('../config/env');

// Water entitlement (CLAUDE.md section 6):
//   remainingFreeLitres = max(0, freeAllowanceLitres - consumedThisPeriod)
//   paid usage          = usage above the free allowance, summed over every period
//   remainingPaidLitres = max(0, purchasedLitres - paid usage)
// Free allowance resets every period (ALLOWANCE_PERIOD). Purchased litres are a
// balance that does not expire. Payments never reset consumption.

// Pump-block reasons issued when no water is available. FREE_ALLOWANCE_EXHAUSTED
// is used when the household has never bought water; TOTAL_WATER_BALANCE_EXHAUSTED
// when free and purchased water are both used up. PAID_ENTITLEMENT_EXHAUSTED is
// the earlier name of the latter, kept so existing command rows are still
// recognised (and lifted) after the rename.
const EXHAUSTED_REASONS = ['FREE_ALLOWANCE_EXHAUSTED', 'TOTAL_WATER_BALANCE_EXHAUSTED', 'PAID_ENTITLEMENT_EXHAUSTED'];
const EPSILON = 1e-9;

const round = (value) => Math.round(Number(value || 0) * 1000) / 1000;

const timezoneOffsetMinutes = (timeZone, date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  const asUtc = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'));
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
};

const pad = (number) => String(number).padStart(2, '0');

const getPeriodWindow = ({ period, timezone }, now = new Date()) => {
  const offset = timezoneOffsetMinutes(timezone, now);
  const local = new Date(now.getTime() + offset * 60000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const day = local.getUTCDate();
  const offsetModifier = `${offset >= 0 ? '+' : ''}${offset} minutes`;

  if (period === 'daily') {
    const start = Date.UTC(year, month, day) - offset * 60000;
    return {
      key: `${year}-${pad(month + 1)}-${pad(day)}`,
      start: new Date(start).toISOString(),
      end: new Date(start + 24 * 60 * 60 * 1000).toISOString(),
      sqlFormat: '%Y-%m-%d',
      offsetModifier,
    };
  }

  if (period === 'monthly') {
    return {
      key: `${year}-${pad(month + 1)}`,
      start: new Date(Date.UTC(year, month, 1) - offset * 60000).toISOString(),
      end: new Date(Date.UTC(year, month + 1, 1) - offset * 60000).toISOString(),
      sqlFormat: '%Y-%m',
      offsetModifier,
    };
  }

  return { key: 'lifetime', start: null, end: null, sqlFormat: 'lifetime', offsetModifier };
};

const laterOf = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
};

const getEntitlement = async (userId, { client, now = new Date(), policy = config.entitlement } = {}) => {
  const window = getPeriodWindow(policy, now);
  const freeAllowanceLitres = Number(policy.freeAllowanceLitres);
  const since = policy.trackingStart || null;

  const [periodUsage, usageAboveAllowance, credited] = await Promise.all([
    waterModel.sumConsumption(userId, {
      startDate: laterOf(window.start, since),
      endDate: window.end,
      client,
    }),
    waterModel.sumUsageAboveAllowance(userId, {
      freeLitres: freeAllowanceLitres,
      periodFormat: window.sqlFormat,
      offsetModifier: window.offsetModifier,
      since,
      client,
    }),
    waterPurchaseModel.sumCreditedLitres(userId, { client }),
  ]);

  const consumedLitres = periodUsage.litres;
  const remainingFreeLitres = Math.max(0, freeAllowanceLitres - consumedLitres);
  const purchasedLitres = credited.litres;
  const paidUsedLitres = usageAboveAllowance;
  const remainingPaidLitres = Math.max(0, purchasedLitres - paidUsedLitres);
  const overdrawnLitres = Math.max(0, paidUsedLitres - purchasedLitres);
  const totalAvailableLitres = remainingFreeLitres + remainingPaidLitres;
  const exhausted = Boolean(policy.enforcementEnabled) && totalAvailableLitres <= EPSILON;

  let reason;
  if (exhausted) {
    reason = purchasedLitres > 0 ? 'TOTAL_WATER_BALANCE_EXHAUSTED' : 'FREE_ALLOWANCE_EXHAUSTED';
  } else if (remainingFreeLitres > EPSILON) {
    reason = 'WITHIN_FREE_ALLOWANCE';
  } else {
    reason = 'PAID_ENTITLEMENT_AVAILABLE';
  }

  return {
    period: policy.period,
    periodKey: window.key,
    periodStart: window.start,
    resetsAt: window.end,
    timezone: policy.timezone,
    enforcementEnabled: Boolean(policy.enforcementEnabled),
    freeAllowanceLitres: round(freeAllowanceLitres),
    consumedLitres: round(consumedLitres),
    freeUsedLitres: round(Math.min(freeAllowanceLitres, consumedLitres)),
    remainingFreeLitres: round(remainingFreeLitres),
    purchasedLitres: round(purchasedLitres),
    paidUsedLitres: round(paidUsedLitres),
    remainingPaidLitres: round(remainingPaidLitres),
    overdrawnLitres: round(overdrawnLitres),
    totalAvailableLitres: round(totalAvailableLitres),
    readingsThisPeriod: periodUsage.readings,
    exhausted,
    reason,
  };
};

module.exports = {
  EXHAUSTED_REASONS,
  getEntitlement,
  getPeriodWindow,
  timezoneOffsetMinutes,
};
