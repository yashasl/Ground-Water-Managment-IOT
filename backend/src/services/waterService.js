const waterModel = require('../models/waterModel');
const allowanceModel = require('../models/allowanceModel');
const deviceModel = require('../models/deviceModel');
const penaltyModel = require('../models/penaltyModel');
const penaltyService = require('./penaltyService');
const pumpAuthorizationService = require('./pumpAuthorizationService');
const { withTransaction, isUniqueConstraintError } = require('../config/db');
const { config } = require('../config/env');
const { generateReadingId } = require('../utils/generateReadingId');
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const realtimeService = require('./realtimeService');


const getMonthRange = (month, year) => {
  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0, 23, 59, 59, 999);
  return { startDate, endDate };
};

const ingestReading = async ({
  deviceId,
  userId,
  eventId,
  sequenceNumber,
  deltaLitres,
  cumulativeLitres,
  deviceTimestamp,
  trusted = false,
}) => {
  const device = await deviceModel.getDeviceById(deviceId);
  if (!device) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }

  if (!trusted && device.user_id !== userId) {
    throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
  }

  const effectiveUserId = trusted ? device.user_id : userId;
  const readingEventId = eventId || generateReadingId();
  const receivedAt = new Date();
  const now = new Date();

  const assertExistingReadingBelongsToDevice = (existing) => {
    if (!existing) {
      return;
    }

    if (existing.device_id !== device.id || existing.user_id !== effectiveUserId) {
      throw new AppError(
        'This reading event ID belongs to a different device.',
        409,
        'EVENT_ID_CONFLICT',
      );
    }
  };

  let result;

  try {
    result = await withTransaction(async (client) => {
      const existing = await waterModel.findByEventId(readingEventId, { client });
      if (existing) {
        assertExistingReadingBelongsToDevice(existing);
        await deviceModel.updateDeviceStatus(
          device.id,
          { connectionStatus: 'online', lastSeen: receivedAt.toISOString() },
          { client },
        );
        return { reading: existing, duplicate: true, penalty: null };
      }

      // Prefer the interval volume. When firmware reports only a cumulative
      // total, add the difference from the previous total instead of adding
      // the total itself. A lower total means the counter was reset, so the
      // new total is the volume since the reset. The first cumulative report
      // is a baseline and adds nothing.
      let effectiveDelta = deltaLitres;
      if (effectiveDelta === undefined || effectiveDelta === null) {
        const previous = await waterModel.getLatestCumulativeByDevice(device.id, { client });
        if (!previous) {
          effectiveDelta = 0;
        } else {
          const previousTotal = Number(previous.cumulative_litres);
          effectiveDelta = cumulativeLitres >= previousTotal ? cumulativeLitres - previousTotal : cumulativeLitres;
        }
        effectiveDelta = Math.round(effectiveDelta * 1000000) / 1000000;

        const maxDelta = config.entitlement.maxReadingDeltaLitres;
        if (maxDelta > 0 && effectiveDelta > maxDelta) {
          throw new AppError(
            `Derived reading volume ${effectiveDelta} L exceeds the plausibility limit of ${maxDelta} L.`,
            422,
            'IMPLAUSIBLE_READING',
          );
        }
      }

      const reading = await waterModel.createReading(
        {
          deviceId: device.id,
          userId: effectiveUserId,
          eventId: readingEventId,
          sequenceNumber,
          deltaLitres: effectiveDelta,
          cumulativeLitres,
          deviceTimestamp: deviceTimestamp || receivedAt.toISOString(),
        },
        { client },
      );

      await deviceModel.updateDeviceStatus(
        device.id,
        { connectionStatus: 'online', lastSeen: receivedAt.toISOString() },
        { client },
      );

      // Recalculate the current month inside the same transaction as the
      // reading so consumption and penalties cannot drift apart.
      const penalty = await penaltyService.recalculatePenaltyForPeriod({
        userId: effectiveUserId,
        billingMonth: now.getMonth() + 1,
        billingYear: now.getFullYear(),
        client,
      });

      return { reading, duplicate: false, penalty };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const existing = await waterModel.findByEventId(readingEventId);
      if (existing) {
        assertExistingReadingBelongsToDevice(existing);
        await deviceModel.updateDeviceStatus(device.id, {
          connectionStatus: 'online',
          lastSeen: receivedAt.toISOString(),
        });
        result = { reading: existing, duplicate: true, penalty: null };
      } else {
        throw error;
      }
    } else {
      throw error;
    }
  }

  const unpaid = await penaltyModel.countUnpaidPenalties(effectiveUserId);

  try {
    await pumpAuthorizationService.evaluateAfterTelemetry(effectiveUserId, {
      hasUnpaidPenalty: Number(unpaid.total) > 0,
    });
  } catch (error) {
    // The reading and penalty are already committed. Surface the failure in
    // logs without turning an accepted meter event into a retry loop.
    logger.error('Pump authorization evaluation failed after telemetry.', {
      userId: effectiveUserId,
      deviceId: device.id,
      eventId: readingEventId,
      message: error.message,
    });
  }

  if (!result.duplicate) {
    realtimeService.notifyUser(effectiveUserId, 'reading');
  }

  return {
    ...result.reading,
    is_duplicate: Boolean(result.duplicate),
    penalty: result.penalty || null,
  };
};

const normalizeDateRange = ({ startDate, endDate, start_date, end_date } = {}) => ({
  startDate: startDate || start_date,
  endDate: endDate || end_date,
});

const listReadings = async (userId, { deviceId, device_id, limit, offset, startDate, endDate, start_date, end_date } = {}) => {
  const selectedDeviceId = deviceId || device_id;
  const range = normalizeDateRange({ startDate, endDate, start_date, end_date });

  if (selectedDeviceId) {
    const device = await deviceModel.getDeviceById(selectedDeviceId);
    if (!device || device.user_id !== userId) {
      throw new AppError('Device not found.', 404, 'DEVICE_NOT_FOUND');
    }
    return waterModel.getReadingsByDevice(selectedDeviceId, { limit, offset, ...range });
  }

  return waterModel.getReadingsByUser(userId, { limit, offset, ...range });
};

const getSummary = async (userId, { month, year } = {}) => {
  const now = new Date();
  const effectiveMonth = month ? Number(month) : now.getMonth() + 1;
  const effectiveYear = year ? Number(year) : now.getFullYear();
  const { startDate, endDate } = getMonthRange(effectiveMonth, effectiveYear);

  const readings = await waterModel.getReadingsByUser(userId, {
    limit: 100000,
    offset: 0,
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
  });

  const consumed = readings.reduce((sum, reading) => sum + Number(reading.delta_litres || 0), 0);
  const allowance = await allowanceModel.getAllowance(userId, {
    month: effectiveMonth,
    year: effectiveYear,
  });
  const allowed = allowance ? Number(allowance.monthly_allowance_litres) : 0;
  const remaining = Math.max(0, allowed - consumed);
  const percentage = allowed > 0 ? Math.round((consumed / allowed) * 100) : 0;
  const excess = Math.max(0, consumed - allowed);
  const daysInMonth = endDate.getDate();
  const elapsedDays = effectiveMonth === now.getMonth() + 1 && effectiveYear === now.getFullYear()
    ? Math.max(now.getDate(), 1)
    : daysInMonth;
  const averageDaily = Math.round(consumed / elapsedDays);
  const projected = Math.round(averageDaily * daysInMonth);

  return {
    period: `${effectiveYear}-${String(effectiveMonth).padStart(2, '0')}`,
    cycleLabel: `${startDate.toISOString().slice(0, 10)} - ${endDate.toISOString().slice(0, 10)}`,
    consumed,
    allowance: allowed,
    remaining,
    percentage,
    excess,
    averageDaily,
    projected,
    readingsCount: readings.length,
    updatedAt: new Date().toISOString(),
  };
};

const getHistory = async (userId, params = {}) => {
  const range = normalizeDateRange(params);
  const readings = await waterModel.getReadingsByUser(userId, {
    limit: params.limit || 200,
    offset: params.offset || 0,
    ...range,
  });
  const daily = await waterModel.getDailyAggregates(userId, range);
  const weekly = await waterModel.getWeeklyAggregates(userId, range);
  const monthly = await waterModel.getMonthlyAggregates(userId, range);

  return {
    readings,
    dailyUsage: daily.map((row) => ({
      date: row.date,
      litres: Number(row.litres || 0),
      readings: Number(row.readings || 0),
    })),
    weeklyUsage: weekly
      .slice()
      .reverse()
      .map((row) => ({
        date: row.week_start,
        label: `Week of ${new Date(row.week_start).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`,
        litres: Number(row.litres || 0),
        readings: Number(row.readings || 0),
      })),
    monthlyUsage: monthly
      .slice()
      .reverse()
      .map((row) => ({
        date: row.month_start,
        label: new Date(row.month_start).toLocaleDateString('en-IN', { month: 'short' }),
        litres: Number(row.litres || 0),
        readings: Number(row.readings || 0),
      })),
    currentUsage: await getSummary(userId, params),
  };
};

module.exports = {
  ingestReading,
  listReadings,
  getSummary,
  getHistory,
};
