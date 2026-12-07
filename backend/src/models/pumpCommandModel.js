const { query } = require('../config/db');

const COLUMNS =
  'id, device_id, command_id, authorized, reason, issued_at, expires_at, acknowledged_at, acknowledgement_status';

const createCommand = async (
  { deviceId, commandId, authorized, reason, expiresAt },
  { client } = {},
) => {
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(
    `INSERT INTO pump_commands (device_id, command_id, authorized, reason, expires_at)
     VALUES (?, ?, ?, ?, ?)
     RETURNING ${COLUMNS}`,
    [deviceId, commandId, authorized, reason, expiresAt],
  );
  return result.rows[0];
};

const getCommandById = async (id, { client } = {}) => {
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(`SELECT ${COLUMNS} FROM pump_commands WHERE id = ? LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const getCommandByCommandId = async (commandId, { client } = {}) => {
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(
    `SELECT ${COLUMNS} FROM pump_commands WHERE command_id = ? LIMIT 1`,
    [commandId],
  );
  return result.rows[0] || null;
};

const getLatestCommandByDevice = async (deviceId, { client } = {}) => {
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(
    `SELECT ${COLUMNS}
     FROM pump_commands
     WHERE device_id = ?
     ORDER BY issued_at DESC, rowid DESC
     LIMIT 1`,
    [deviceId],
  );
  return result.rows[0] || null;
};

const listCommandsByDevice = async (deviceId, { limit = 50, offset = 0 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM pump_commands
     WHERE device_id = ?
     ORDER BY issued_at DESC
     LIMIT ?2 OFFSET ?3`,
    [deviceId, limit, offset],
  );
  return result.rows;
};

const listPendingCommands = async ({ limit = 100 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM pump_commands
     WHERE acknowledgement_status = 'pending'
       AND expires_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     ORDER BY issued_at ASC
     LIMIT ?`,
    [limit],
  );
  return result.rows;
};

const acknowledgeCommand = async (commandId, { acknowledgementStatus, deviceId } = {}, { client } = {}) => {
  const runner = client ? client.query.bind(client) : query;
  const values = [commandId, acknowledgementStatus];
  const deviceCondition = deviceId ? ` AND device_id = ?3` : '';

  if (deviceId) {
    values.push(deviceId);
  }

  const result = await runner(
    `UPDATE pump_commands
     SET acknowledgement_status = ?2,
         acknowledged_at = CASE
           WHEN ?2 IN ('acknowledged', 'failed', 'expired')
           THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           ELSE NULL
         END
     WHERE command_id = ?1${deviceCondition}
     RETURNING ${COLUMNS}`,
    values,
  );
  return result.rows[0] || null;
};

// Households with at least one device whose most recent command is a revoke
// for one of the given reasons.
const listUsersWithLatestRevokeReason = async (reasons) => {
  if (!reasons.length) {
    return [];
  }
  const placeholders = reasons.map((_, index) => `?${index + 1}`).join(', ');
  const result = await query(
    `SELECT DISTINCT d.user_id AS user_id
     FROM devices d
     JOIN pump_commands pc ON pc.id = (
       SELECT latest.id FROM pump_commands latest
       WHERE latest.device_id = d.id
       ORDER BY latest.issued_at DESC, latest.rowid DESC
       LIMIT 1
     )
     WHERE pc.authorized = 0 AND pc.reason IN (${placeholders})`,
    reasons,
  );
  return result.rows.map((row) => row.user_id);
};

const markExpiredCommands = async () => {
  const result = await query(
    `UPDATE pump_commands
     SET acknowledgement_status = 'expired',
         acknowledged_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE acknowledgement_status = 'pending'
       AND expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     RETURNING id, device_id, command_id, authorized, reason, expires_at`,
  );
  return result.rows;
};

const acknowledgeCommandById = async (id, { acknowledgementStatus } = {}, { client } = {}) => {
  const runner = client ? client.query.bind(client) : query;
  const result = await runner(
    `UPDATE pump_commands
     SET acknowledgement_status = ?2,
         acknowledged_at = CASE
           WHEN ?2 IN ('acknowledged', 'failed', 'expired')
           THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           ELSE NULL
         END
     WHERE id = ?1
     RETURNING ${COLUMNS}`,
    [id, acknowledgementStatus],
  );
  return result.rows[0] || null;
};

module.exports = {
  listUsersWithLatestRevokeReason,
  createCommand,
  getCommandById,
  getCommandByCommandId,
  getLatestCommandByDevice,
  listCommandsByDevice,
  listPendingCommands,
  acknowledgeCommand,
  acknowledgeCommandById,
  markExpiredCommands,
};
