const { query } = require('../config/db');

const COLUMNS =
  'id, user_id, allowance_id, billing_month, billing_year, allowed_litres, consumed_litres, excess_litres, penalty_rate, penalty_amount, payment_status, created_at, updated_at';

const exec = (client, text, params) => (client ? client.query(text, params) : query(text, params));

const createPenalty = async (
  {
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
  },
  { client } = {},
) => {
  const result = await exec(
    client,
    `INSERT INTO penalties (user_id, allowance_id, billing_month, billing_year, allowed_litres, consumed_litres, excess_litres, penalty_rate, penalty_amount, payment_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING ${COLUMNS}`,
    [userId, allowanceId, billingMonth, billingYear, allowedLitres, consumedLitres, excessLitres, penaltyRate, penaltyAmount, paymentStatus],
  );
  return result.rows[0];
};

const getPenaltyById = async (id, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS} FROM penalties WHERE id = ? LIMIT 1`,
    [id],
  );
  return result.rows[0] || null;
};

const getPenaltyByUserPeriod = async (userId, billingYear, billingMonth, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS}
     FROM penalties
     WHERE user_id = ? AND billing_year = ? AND billing_month = ?
     LIMIT 1`,
    [userId, billingYear, billingMonth],
  );
  return result.rows[0] || null;
};

const getPenaltiesByUser = async (userId, { status, limit = 50, offset = 0 } = {}, { client } = {}) => {
  const conditions = [];
  const values = [userId];

  if (status) {
    values.push(status);
    conditions.push(`payment_status = ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `AND ${conditions.join(' AND ')}` : '';
  values.push(limit, offset);
  const result = await exec(
    client,
    `SELECT ${COLUMNS}
     FROM penalties
     WHERE user_id = ?1 ${whereClause}
     ORDER BY billing_year DESC, billing_month DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );
  return result.rows;
};

const countUnpaidPenalties = async (userId, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT COUNT(*) AS total, COALESCE(SUM(penalty_amount), 0) AS amount
     FROM penalties
     WHERE user_id = ? AND payment_status = 'unpaid'`,
    [userId],
  );
  return result.rows[0];
};

const listPenaltiesAdmin = async ({ userId, status, billingYear, billingMonth, limit = 50, offset = 0 } = {}) => {
  const conditions = [];
  const values = [];

  if (userId) {
    values.push(userId);
    conditions.push(`p.user_id = ?${values.length}`);
  }

  if (status) {
    values.push(status);
    conditions.push(`p.payment_status = ?${values.length}`);
  }

  if (billingYear) {
    values.push(billingYear);
    conditions.push(`p.billing_year = ?${values.length}`);
  }

  if (billingMonth) {
    values.push(billingMonth);
    conditions.push(`p.billing_month = ?${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*) AS total FROM penalties p ${whereClause}`, values);

  values.push(limit, offset);
  const result = await query(
    `SELECT p.id, p.user_id, p.allowance_id, p.billing_month, p.billing_year, p.allowed_litres,
            p.consumed_litres, p.excess_litres, p.penalty_rate, p.penalty_amount, p.payment_status,
            p.created_at, p.updated_at, u.name AS household_name, u.email AS household_email
     FROM penalties p
     JOIN users u ON u.id = p.user_id
     ${whereClause}
     ORDER BY p.billing_year DESC, p.billing_month DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );

  return {
    penalties: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

const updatePenaltyAmounts = async (
  id,
  { allowedLitres, consumedLitres, excessLitres, penaltyRate, penaltyAmount },
  { client } = {},
) => {
  const result = await exec(
    client,
    `UPDATE penalties
     SET allowed_litres = ?2,
         consumed_litres = ?3,
         excess_litres = ?4,
         penalty_rate = ?5,
         penalty_amount = ?6,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?1 AND payment_status = 'unpaid'
     RETURNING ${COLUMNS}`,
    [id, allowedLitres, consumedLitres, excessLitres, penaltyRate, penaltyAmount],
  );
  return result.rows[0] || null;
};

const markPenaltyPaid = async (id, { client } = {}) => {
  const result = await exec(
    client,
    `UPDATE penalties
     SET payment_status = 'paid', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND payment_status = 'unpaid'
     RETURNING ${COLUMNS}`,
    [id],
  );
  return result.rows[0] || null;
};

const markPenaltyUnpaid = async (id, { client } = {}) => {
  const result = await exec(
    client,
    `UPDATE penalties
     SET payment_status = 'unpaid', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND payment_status = 'paid'
     RETURNING ${COLUMNS}`,
    [id],
  );
  return result.rows[0] || null;
};

const markPenaltyWaived = async (id, { client } = {}) => {
  const result = await exec(
    client,
    `UPDATE penalties
     SET payment_status = 'waived', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ?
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
  countUnpaidPenalties,
  listPenaltiesAdmin,
  updatePenaltyAmounts,
  markPenaltyPaid,
  markPenaltyUnpaid,
  markPenaltyWaived,
};
