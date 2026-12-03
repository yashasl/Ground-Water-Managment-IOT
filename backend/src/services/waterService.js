const waterModel = require('../models/waterModel');
const allowanceModel = require('../models/allowanceModel');
const { generateReadingId } = require('../utils/generateReadingId');

const ingestReading = async ({
  deviceId,
  userId,
  eventId,
  sequenceNumber,
  deltaLitres,
  cumulativeLitres,
  deviceTimestamp,
}) => {
  const readingEventId = eventId || generateReadingId();
  const existing = await waterModel.findByEventId(readingEventId);
  if (existing) {
    return existing;
  }

  return waterModel.createReading({
    deviceId,
    userId,
    eventId: readingEventId,
    sequenceNumber,
    deltaLitres,
    cumulativeLitres,
    deviceTimestamp,
  });
};

const listReadings = async (userId, { deviceId, limit, offset, startDate, endDate } = {}) => {
  if (deviceId) {
    return waterModel.getReadingsByDevice(deviceId, { limit, offset });
  }
  return waterModel.getReadingsByUser(userId, { limit, offset, startDate, endDate });
};

const getSummary = async (userId, { month, year } = {}) => {
  const now = new Date();
  const effectiveMonth = month ? Number(month) : now.getMonth() + 1;
  const effectiveYear = year ? Number(year) : now.getFullYear();
  const startDate = new Date(effectiveYear, effectiveMonth - 1, 1);
  const endDate = new Date(effectiveYear, effectiveMonth, 0);

  const readings = await waterModel.getReadingsByUser(userId, {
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

  return {
    period: `${effectiveYear}-${String(effectiveMonth).padStart(2, '0')}`,
    cycleLabel: `${startDate.toISOString().slice(0, 10)} - ${endDate.toISOString().slice(0, 10)}`,
    consumed,
    allowance: allowed,
    remaining,
    percentage,
    excess,
    averageDaily: readings.length ? Math.round(consumed / readings.length) : 0,
    projected: consumed,
    readingsCount: readings.length,
    updatedAt: new Date().toISOString(),
  };
};

const getHistory = async (userId, params = {}) => {
  const { startDate, endDate } = params;
  const readings = await waterModel.getReadingsByUser(userId, {
    limit: params.limit || 200,
    offset: params.offset || 0,
    startDate,
    endDate,
  });
  const daily = await waterModel.getDailyAggregates(userId, { startDate, endDate });

  return {
    readings,
    dailyUsage: daily.map((row) => ({
      date: row.date,
      litres: Number(row.litres || 0),
      readings: Number(row.readings || 0),
    })),
    weeklyUsage: [],
    monthlyUsage: [],
    currentUsage: await getSummary(userId, params),
  };
};

module.exports = {
  ingestReading,
  listReadings,
  getSummary,
  getHistory,
};
