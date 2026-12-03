const { query } = require('../config/db');

const COLUMNS = 'id, user_id, action, entity_type, entity_id, details, created_at';

const createAuditLog = async ({ userId, action, entityType, entityId, details = {} }) => {
  const result = await query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     RETURNING ${COLUMNS}`,
    [userId, action, entityType, entityId, JSON.stringify(details)],
  );
  return result.rows[0];
};

module.exports = {
  createAuditLog,
};
