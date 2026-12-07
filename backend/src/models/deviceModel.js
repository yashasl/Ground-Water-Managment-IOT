const { query } = require('../config/db');

const COLUMNS =
  'id, user_id, device_name, device_identifier, mqtt_client_id, connection_status, pump_state, firmware_version, last_error, last_status, last_seen, created_at, updated_at';

const exec = (client, text, params) => (client ? client.query(text, params) : query(text, params));

const createDevice = async ({ userId, deviceName, deviceIdentifier, mqttClientId }, { client } = {}) => {
  const result = await exec(
    client,
    `INSERT INTO devices (user_id, device_name, device_identifier, mqtt_client_id)
     VALUES (?, ?, ?, ?)
     RETURNING ${COLUMNS}`,
    [userId, deviceName, deviceIdentifier, mqttClientId],
  );
  return result.rows[0];
};

const getDeviceById = async (id, { client } = {}) => {
  const result = await exec(client, `SELECT ${COLUMNS} FROM devices WHERE id = ? LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const getDeviceByIdentifier = async (deviceIdentifier, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS} FROM devices WHERE device_identifier = ? LIMIT 1`,
    [deviceIdentifier],
  );
  return result.rows[0] || null;
};

const listDevicesByUser = async (userId, { limit = 50, offset = 0 } = {}, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS}
     FROM devices
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?2 OFFSET ?3`,
    [userId, limit, offset],
  );
  return result.rows;
};

const listDevicesAdmin = async ({ limit = 50, offset = 0, connectionStatus, search } = {}) => {
  const conditions = [];
  const values = [];

  if (connectionStatus) {
    values.push(connectionStatus);
    conditions.push(`d.connection_status = ?${values.length}`);
  }

  if (search) {
    values.push(`%${search}%`);
    conditions.push(`(d.device_name LIKE ?${values.length} OR d.device_identifier LIKE ?${values.length} OR u.name LIKE ?${values.length})`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(
    `SELECT COUNT(*) AS total FROM devices d JOIN users u ON u.id = d.user_id ${whereClause}`,
    values,
  );

  values.push(limit, offset);
  const result = await query(
    `SELECT d.id, d.user_id, d.device_name, d.device_identifier, d.mqtt_client_id, d.connection_status,
            d.pump_state, d.firmware_version, d.last_error, d.last_status, d.last_seen, d.created_at, d.updated_at,
            u.name AS household_name, u.email AS household_email
     FROM devices d
     JOIN users u ON u.id = d.user_id
     ${whereClause}
     ORDER BY d.created_at DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );

  return {
    devices: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

const updateDeviceStatus = async (
  id,
  {
    connectionStatus,
    lastSeen,
    pumpState,
    firmwareVersion,
    lastError,
    lastStatus,
  } = {},
  { client } = {},
) => {
  const fields = [];
  const values = [];

  if (connectionStatus !== undefined) {
    values.push(connectionStatus);
    fields.push(`connection_status = ?${values.length}`);
  }

  if (lastSeen !== undefined) {
    values.push(lastSeen);
    fields.push(`last_seen = ?${values.length}`);
  }

  if (pumpState !== undefined) {
    values.push(pumpState);
    fields.push(`pump_state = ?${values.length}`);
  }

  if (firmwareVersion !== undefined) {
    values.push(firmwareVersion);
    fields.push(`firmware_version = ?${values.length}`);
  }

  if (lastError !== undefined) {
    values.push(lastError);
    fields.push(`last_error = ?${values.length}`);
  }

  if (lastStatus !== undefined) {
    values.push(lastStatus);
    fields.push(`last_status = ?${values.length}`);
  }

  if (fields.length === 0) {
    return getDeviceById(id, { client });
  }

  values.push(id);
  const result = await exec(
    client,
    `UPDATE devices
     SET ${fields.join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?${values.length}
     RETURNING ${COLUMNS}`,
    values,
  );
  return result.rows[0] || null;
};

const markStaleDevicesOffline = async (thresholdSeconds) => {
  const result = await query(
    `UPDATE devices
     SET connection_status = 'offline', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE connection_status = 'online'
       AND (last_seen IS NULL OR last_seen < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?))
     RETURNING id, user_id, device_identifier, last_seen`,
    [`-${thresholdSeconds} seconds`],
  );
  return result.rows;
};

module.exports = {
  createDevice,
  getDeviceById,
  getDeviceByIdentifier,
  listDevicesByUser,
  listDevicesAdmin,
  updateDeviceStatus,
  markStaleDevicesOffline,
};
