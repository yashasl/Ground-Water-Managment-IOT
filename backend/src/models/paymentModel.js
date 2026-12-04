const { query } = require('../config/db');

const COLUMNS =
  'id, user_id, penalty_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status, signature_verified, paid_at, created_at, updated_at';

const exec = (client, text, params) => (client ? client.query(text, params) : query(text, params));

const createPayment = async (
  { userId, penaltyId, orderId, amount, currency = 'INR', status = 'created' },
  { client } = {},
) => {
  const result = await exec(
    client,
    `INSERT INTO payments (user_id, penalty_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     RETURNING ${COLUMNS}`,
    [userId, penaltyId, orderId, null, amount, currency, status],
  );
  return result.rows[0];
};

const getPaymentByOrderId = async (orderId, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS} FROM payments WHERE razorpay_order_id = ? LIMIT 1`,
    [orderId],
  );
  return result.rows[0] || null;
};

const getPaymentByPaymentId = async (paymentId, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS} FROM payments WHERE razorpay_payment_id = ? LIMIT 1`,
    [paymentId],
  );
  return result.rows[0] || null;
};

const getPaymentById = async (id, { client } = {}) => {
  const result = await exec(client, `SELECT ${COLUMNS} FROM payments WHERE id = ? LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const getActivePaymentByPenalty = async (penaltyId, { client } = {}) => {
  const result = await exec(
    client,
    `SELECT ${COLUMNS}
     FROM payments
     WHERE penalty_id = ? AND payment_status IN ('created', 'pending')
     ORDER BY created_at DESC
     LIMIT 1`,
    [penaltyId],
  );
  return result.rows[0] || null;
};

const updatePaymentStatus = async (
  { orderId, paymentId, status, signatureVerified, paidAt },
  { client } = {},
) => {
  const fields = [];
  const values = [];

  if (status !== undefined) {
    values.push(status);
    fields.push(`payment_status = ?${values.length}`);
  }

  if (paymentId !== undefined) {
    values.push(paymentId);
    fields.push(`razorpay_payment_id = ?${values.length}`);
  }

  if (signatureVerified !== undefined) {
    values.push(signatureVerified);
    fields.push(`signature_verified = ?${values.length}`);
  }

  if (paidAt !== undefined) {
    values.push(paidAt);
    fields.push(`paid_at = ?${values.length}`);
  }

  if (fields.length === 0) {
    return orderId ? getPaymentByOrderId(orderId, { client }) : getPaymentByPaymentId(paymentId, { client });
  }

  const whereValue = orderId !== undefined ? orderId : paymentId;
  const whereColumn = orderId !== undefined ? 'razorpay_order_id' : 'razorpay_payment_id';
  values.push(whereValue);
  fields.push(`updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`);

  const result = await exec(
    client,
    `UPDATE payments
     SET ${fields.join(', ')}
     WHERE ${whereColumn} = ?${values.length}
     RETURNING ${COLUMNS}`,
    values,
  );
  return result.rows[0] || null;
};

const listPaymentsByUser = async (userId, { limit = 50, offset = 0 } = {}) => {
  const result = await query(
    `SELECT p.id, p.user_id, p.penalty_id, p.razorpay_order_id, p.razorpay_payment_id, p.amount,
            p.currency, p.payment_status, p.signature_verified, p.paid_at, p.created_at, p.updated_at,
            pn.billing_month, pn.billing_year
     FROM payments p
     JOIN penalties pn ON pn.id = p.penalty_id
     WHERE p.user_id = ?
     ORDER BY p.created_at DESC
     LIMIT ?2 OFFSET ?3`,
    [userId, limit, offset],
  );
  return result.rows;
};

const listPaymentsAdmin = async ({ userId, status, limit = 50, offset = 0 } = {}) => {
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

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*) AS total FROM payments p ${whereClause}`, values);

  values.push(limit, offset);
  const result = await query(
    `SELECT p.id, p.user_id, p.penalty_id, p.razorpay_order_id, p.razorpay_payment_id, p.amount,
            p.currency, p.payment_status, p.signature_verified, p.paid_at, p.created_at, p.updated_at,
            pn.billing_month, pn.billing_year, u.name AS household_name, u.email AS household_email
     FROM payments p
     JOIN penalties pn ON pn.id = p.penalty_id
     JOIN users u ON u.id = p.user_id
     ${whereClause}
     ORDER BY p.created_at DESC
     LIMIT ?${values.length - 1} OFFSET ?${values.length}`,
    values,
  );

  return {
    payments: result.rows,
    total: countResult.rows[0].total,
    limit,
    offset,
  };
};

module.exports = {
  createPayment,
  getPaymentByOrderId,
  getPaymentByPaymentId,
  getPaymentById,
  getActivePaymentByPenalty,
  updatePaymentStatus,
  listPaymentsByUser,
  listPaymentsAdmin,
};
