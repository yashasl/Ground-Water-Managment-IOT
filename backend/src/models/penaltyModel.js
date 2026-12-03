const { query } = require('../config/db');

const COLUMNS = 'id, user_id, allowance_id, billing_month, billing_year, allowed_litres, consumed_litres, excess_litres, penalty_rate, penalty_amount, payment_status, created_at, updated_at';

const createPenalty = async ({
  userId,
  allowanceId,
  billingMonth,
  billingYear,
  allowedLitres,
  consumedLitres,
  excessLitres,
  penaltyRate,
  penaltyAmount,
  paymentStatus = 'unpaid',
}) => {
  const result = await query(
    `INSERT INTO penalties (user_id, allowance_id, billing_month, billing_year, allowed_litres, consumed_litres, excess_litres, penalty_rate, penalty_amount, payment_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING ${COLUMNS}`,
    [userId, allowanceId, billingMonth, billingYear, allowedLitres, consumedLitres, excessLitres, penaltyRate, penaltyAmount, paymentStatus],
  );
  return result.rows[0];
};

const getPenaltyById = async (id) => {
  const result = await query(`SELECT ${COLUMNS} FROM penalties WHERE id = $1 LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const getPenaltyByUserPeriod = async (userId, billingYear, billingMonth) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM penalties
     WHERE user_id = $1 AND billing_year = $2 AND billing_month = $3
     LIMIT 1`,
    [userId, billingYear, billingMonth],
  );
  return result.rows[0] || null;
};

const getPenaltiesByUser = async (userId, { status, limit = 50, offset = 0 } = {}) => {
  const conditions = [];
  const values = [userId];

  if (status) {
    values.push(status);
    conditions.push(`payment_status = $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  values.push(limit, offset);
  const result = await query(
    `SELECT ${COLUMNS}
     FROM penalties
     WHERE user_id = $1 ${whereClause}
     ORDER BY billing_year DESC, billing_month DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );
  return result.rows;
};

const listPenaltiesAdmin = async ({ userId, status, billingYear, billingMonth, limit = 50, offset = 0 } = {}) => {
  const conditions = [];
  const values = [];

  if (userId) {
    values.push(userId);
    conditions.push(`user_id = $${values.length}`);
  }

  if (status) {
    values.push(status);
    conditions.push(`payment_status = $${values.length}`);
  }

  if (billingYear) {
    values.push(billingYear);
    conditions.push(`billing_year = $${values.length}`);
  }

  if (billingMonth) {
    values.push(billingMonth);
    conditions.push(`billing_month = $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*)::int AS total FROM penalties ${whereClause}`, values);

  values.push(limit, offset);
  const result = await query(
    `SELECT ${COLUMNS}
     FROM penalties
     ${whereClause}
     ORDER BY billing_year DESC, billing_month DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  );

  return {
    penalties: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

const markPenaltyPaid = async (id) => {
  const result = await query(
    `UPDATE penalties
     SET payment_status = 'paid', updated_at = NOW()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [id],
  );
  return result.rows[0] || null;
};

const markPenaltyWaived = async (id) => {
  const result = await query(
    `UPDATE penalties
     SET payment_status = 'waived', updated_at = NOW()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [id],
  );
  return result.rows[0] || null;
};

module.exports = {
  createPenalty,
  getPenaltyById,
  getPenaltyByUserPeriod,
  getPenaltiesByUser,
  listPenaltiesAdmin,
  markPenaltyPaid,
  markPenaltyWaived,
};
