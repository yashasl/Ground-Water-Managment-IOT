const { query } = require('../config/db');

const COLUMNS = 'id, device_id, command_id, authorized, reason, issued_at, expires_at, acknowledged_at, acknowledgement_status';

const createCommand = async ({ deviceId, commandId, authorized, reason, expiresAt }) => {
  const result = await query(
    `INSERT INTO pump_commands (device_id, command_id, authorized, reason, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNS}`,
    [deviceId, commandId, authorized, reason, expiresAt],
  );
  return result.rows[0];
};

const getCommandById = async (id) => {
  const result = await query(`SELECT ${COLUMNS} FROM pump_commands WHERE id = $1 LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const listCommandsByDevice = async (deviceId, { limit = 50, offset = 0 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM pump_commands
     WHERE device_id = $1
     ORDER BY issued_at DESC
     LIMIT $2 OFFSET $3`,
    [deviceId, limit, offset],
  );
  return result.rows;
};

const acknowledgeCommand = async (commandId, { acknowledgementStatus }) => {
  const result = await query(
    `UPDATE pump_commands
     SET acknowledgement_status = $2,
         acknowledged_at = CASE WHEN $2 IN ('acknowledged', 'failed', 'expired') THEN NOW() ELSE NULL END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [commandId, acknowledgementStatus],
  );
  return result.rows[0] || null;
};

module.exports = {
  createCommand,
  getCommandById,
  listCommandsByDevice,
  acknowledgeCommand,
};
