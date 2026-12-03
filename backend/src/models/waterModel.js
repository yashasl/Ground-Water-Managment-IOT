const { query } = require('../config/db');

const COLUMNS = 'id, device_id, user_id, event_id, sequence_number, delta_litres, cumulative_litres, device_timestamp, received_at';

const findByEventId = async (eventId) => {
  const result = await query(`SELECT ${COLUMNS} FROM water_readings WHERE event_id = $1 LIMIT 1`, [eventId]);
  return result.rows[0] || null;
};

const createReading = async ({
  deviceId,
  userId,
  eventId,
  sequenceNumber,
  deltaLitres,
  cumulativeLitres,
  deviceTimestamp,
}) => {
  const result = await query(
    `INSERT INTO water_readings (device_id, user_id, event_id, sequence_number, delta_litres, cumulative_litres, device_timestamp)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNS}`,
    [deviceId, userId, eventId, sequenceNumber, deltaLitres, cumulativeLitres, deviceTimestamp],
  );
  return result.rows[0];
};

const getReadingsByDevice = async (deviceId, { limit = 100, offset = 0 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM water_readings
     WHERE device_id = $1
     ORDER BY received_at DESC
     LIMIT $2 OFFSET $3`,
    [deviceId, limit, offset],
  );
  return result.rows;
};

const getReadingsByUser = async (userId, { limit = 100, offset = 0, startDate, endDate } = {}) => {
  const conditions = [];
  const values = [userId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= $${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  values.push(limit, offset);

  const result = await query(
    `SELECT ${COLUMNS}
     FROM water_readings
     WHERE user_id = $1 ${whereClause}
     ORDER BY received_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return result.rows;
};

const getDailyAggregates = async (userId, { startDate, endDate } = {}) => {
  const conditions = [];
  const values = [userId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= $${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  const result = await query(
    `SELECT date_trunc('day', received_at)::date AS date, SUM(delta_litres) AS litres, COUNT(*)::int AS readings
     FROM water_readings
     WHERE user_id = $1 ${whereClause}
     GROUP BY 1
     ORDER BY 1`,
    values,
  );
  return result.rows;
};

module.exports = {
  findByEventId,
  createReading,
  getReadingsByDevice,
  getReadingsByUser,
  getDailyAggregates,
};
