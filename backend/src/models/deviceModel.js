const { query } = require('../config/db');

const COLUMNS = 'id, user_id, device_name, device_identifier, mqtt_client_id, connection_status, last_seen, created_at, updated_at';

const createDevice = async ({ userId, deviceName, deviceIdentifier, mqttClientId }) => {
  const result = await query(
    `INSERT INTO devices (user_id, device_name, device_identifier, mqtt_client_id)
     VALUES ($1, $2, $3, $4)
     RETURNING ${COLUMNS}`,
    [userId, deviceName, deviceIdentifier, mqttClientId],
  );
  return result.rows[0];
};

const getDeviceById = async (id) => {
  const result = await query(`SELECT ${COLUMNS} FROM devices WHERE id = $1 LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const getDeviceByIdentifier = async (deviceIdentifier) => {
  const result = await query(`SELECT ${COLUMNS} FROM devices WHERE device_identifier = $1 LIMIT 1`, [deviceIdentifier]);
  return result.rows[0] || null;
};

const listDevicesByUser = async (userId, { limit = 50, offset = 0 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM devices
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  return result.rows;
};

const listDevicesAdmin = async ({ limit = 50, offset = 0, connectionStatus, search } = {}) => {
  const conditions = [];
  const values = [];

  if (connectionStatus) {
    values.push(connectionStatus);
    conditions.push(`d.connection_status = $${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(d.device_name ILIKE $${values.length} OR d.device_identifier ILIKE $${values.length} OR u.name ILIKE $${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(
    `SELECT COUNT(*)::int AS total FROM devices d JOIN users u ON u.id = d.user_id ${whereClause}`,
    values,
  );

  values.push(limit, offset);
  const result = await query(
    `SELECT d.id, d.user_id, d.device_name, d.device_identifier, d.mqtt_client_id, d.connection_status, d.last_seen, d.created_at, d.updated_at, u.name AS household_name, u.email AS household_email
     FROM devices d
     JOIN users u ON u.id = d.user_id
     ${whereClause}
     ORDER BY d.created_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );

  return {
    devices: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

const updateDeviceStatus = async (id, { connectionStatus, lastSeen } = {}) => {
  const fields = [];
  const values = [];

  if (connectionStatus !== undefined) {
    values.push(connectionStatus);
    fields.push(`connection_status = $${values.length}`);
  }

  if (lastSeen !== undefined) {
    values.push(lastSeen);
    fields.push(`last_seen = $${values.length}`);
  }

  if (fields.length === 0) {
    return getDeviceById(id);
  }

  values.push(id);
  const result = await query(
    `UPDATE devices
     SET ${fields.join(', ')}
     WHERE id = $${values.length}
     RETURNING ${COLUMNS}`,
    values,
  );
  return result.rows[0] || null;
};

module.exports = {
  createDevice,
  getDeviceById,
  getDeviceByIdentifier,
  listDevicesByUser,
  listDevicesAdmin,
  updateDeviceStatus,
};
