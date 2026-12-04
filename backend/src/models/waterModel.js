const { query } = require('../config/db');

const COLUMNS =
  'id, device_id, user_id, event_id, sequence_number, delta_litres, cumulative_litres, device_timestamp, received_at';
const READ_COLUMNS = `${COLUMNS}, (SELECT d.device_identifier FROM devices d WHERE d.id = water_readings.device_id) AS device_identifier`;

const exec = (client, text, params) => (client ? client.query(text, params) : query(text, params));

const findByEventId = async (eventId, { client } = {}) => {
  const result = await exec(client, `SELECT ${COLUMNS} FROM water_readings WHERE event_id = ? LIMIT 1`, [
    eventId,
  ]);
  return result.rows[0] || null;
};

const createReading = async (
  { deviceId, userId, eventId, sequenceNumber, deltaLitres, cumulativeLitres, deviceTimestamp },
  { client } = {},
) => {
  const result = await exec(
    client,
    `INSERT INTO water_readings (device_id, user_id, event_id, sequence_number, delta_litres, cumulative_litres, device_timestamp)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     RETURNING ${COLUMNS}`,
    [deviceId, userId, eventId, sequenceNumber, deltaLitres, cumulativeLitres, deviceTimestamp],
  );
  return result.rows[0];
};

const getReadingsByDevice = async (deviceId, { limit = 100, offset = 0, startDate, endDate } = {}) => {
  const conditions = [];
  const values = [deviceId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= ?${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  values.push(limit, offset);

  const result = await query(
    `SELECT ${READ_COLUMNS}
     FROM water_readings
     WHERE device_id = ?1 ${whereClause}
     ORDER BY received_at DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );
  return result.rows;
};

const getReadingsByUser = async (
  userId,
  { limit = 100, offset = 0, startDate, endDate, client } = {},
) => {
  const conditions = [];
  const values = [userId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= ?${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  values.push(limit, offset);
  const runner = client ? client.query.bind(client) : query;

  const result = await runner(
    `SELECT ${READ_COLUMNS}
     FROM water_readings
     WHERE user_id = ?1 ${whereClause}
     ORDER BY received_at DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );
  return result.rows;
};

const getDailyAggregates = async (userId, { startDate, endDate } = {}) => {
  const conditions = [];
  const values = [userId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= ?${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  const result = await query(
    `SELECT strftime('%Y-%m-%d', received_at) AS date,
            SUM(delta_litres) AS litres,
            COUNT(*) AS readings
     FROM water_readings
     WHERE user_id = ?1 ${whereClause}
     GROUP BY 1
     ORDER BY 1`,
    values,
  );
  return result.rows;
};

const getWeeklyAggregates = async (userId, { startDate, endDate } = {}) => {
  const conditions = [];
  const values = [userId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= ?${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  const result = await query(
    `SELECT strftime('%Y-%m-%d', received_at, '-6 days', 'weekday 1') AS week_start,
            SUM(delta_litres) AS litres,
            COUNT(*) AS readings
     FROM water_readings
     WHERE user_id = ?1 ${whereClause}
     GROUP BY 1
     ORDER BY 1 DESC
     LIMIT 8`,
    values,
  );
  return result.rows;
};

const getMonthlyAggregates = async (userId, { startDate, endDate } = {}) => {
  const conditions = [];
  const values = [userId];

  if (startDate) {
    values.push(startDate);
    conditions.push(`received_at >= ?${values.length}`);
  }

  if (endDate) {
    values.push(endDate);
    conditions.push(`received_at <= ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  const result = await query(
    `SELECT strftime('%Y-%m-01', received_at) AS month_start,
            SUM(delta_litres) AS litres,
            COUNT(*) AS readings
     FROM water_readings
     WHERE user_id = ?1 ${whereClause}
     GROUP BY 1
     ORDER BY 1 DESC
     LIMIT 6`,
    values,
  );
  return result.rows;
};

const getNetworkDailyAggregates = async ({ days = 14 } = {}) => {
  const result = await query(
    `SELECT strftime('%Y-%m-%d', received_at) AS date,
            SUM(delta_litres) AS litres,
            COUNT(*) AS readings
     FROM water_readings
     WHERE received_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)
     GROUP BY 1
     ORDER BY 1`,
    [`-${days} days`],
  );
  return result.rows;
};

const getNetworkMonthlyAggregates = async ({ months = 6 } = {}) => {
  const result = await query(
    `SELECT strftime('%Y-%m-01', received_at) AS month_start,
            SUM(delta_litres) AS litres,
            COUNT(*) AS readings
     FROM water_readings
     WHERE received_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', 'start of month', ?)
     GROUP BY 1
     ORDER BY 1`,
    [`-${months} months`],
  );
  return result.rows;
};

const getLatestReadingByDevice = async (deviceId) => {
  const result = await query(
    `SELECT ${READ_COLUMNS}
     FROM water_readings
     WHERE device_id = ?
     ORDER BY received_at DESC
     LIMIT 1`,
    [deviceId],
  );
  return result.rows[0] || null;
};

const countReadingsForUserSince = async (userId, startDate) => {
  const result = await query(
    `SELECT COUNT(*) AS total, COALESCE(SUM(delta_litres), 0) AS litres
     FROM water_readings
     WHERE user_id = ? AND received_at >= ?`,
    [userId, startDate],
  );
  return result.rows[0];
};

module.exports = {
  findByEventId,
  createReading,
  getReadingsByDevice,
  getReadingsByUser,
  getDailyAggregates,
  getWeeklyAggregates,
  getMonthlyAggregates,
  getNetworkDailyAggregates,
  getNetworkMonthlyAggregates,
  getLatestReadingByDevice,
  countReadingsForUserSince,
};
