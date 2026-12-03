const { query } = require('../config/db');

const COLUMNS = 'id, user_id, penalty_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status, signature_verified, paid_at, created_at, updated_at';

const createPayment = async ({
  userId,
  penaltyId,
  orderId,
  amount,
  currency = 'INR',
  status = 'created',
}) => {
  const result = await query(
    `INSERT INTO payments (user_id, penalty_id, razorpay_order_id, razorpay_payment_id, amount, currency, payment_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNS}`,
    [userId, penaltyId, orderId, null, amount, currency, status],
  );
  return result.rows[0];
};

const getPaymentByOrderId = async (orderId) => {
  const result = await query(`SELECT ${COLUMNS} FROM payments WHERE razorpay_order_id = $1 LIMIT 1`, [orderId]);
  return result.rows[0] || null;
};

const getPaymentByPaymentId = async (paymentId) => {
  const result = await query(`SELECT ${COLUMNS} FROM payments WHERE razorpay_payment_id = $1 LIMIT 1`, [paymentId]);
  return result.rows[0] || null;
};

const getPaymentById = async (id) => {
  const result = await query(`SELECT ${COLUMNS} FROM payments WHERE id = $1 LIMIT 1`, [id]);
  return result.rows[0] || null;
};

const updatePaymentStatus = async ({ orderId, paymentId, status, signatureVerified, paidAt }) => {
  const fields = [];
  const values = [];

  if (status !== undefined) {
    values.push(status);
    fields.push(`payment_status = $${values.length}`);
  }

  if (paymentId !== undefined) {
    values.push(paymentId);
    fields.push(`razorpay_payment_id = $${values.length}`);
  }

  if (signatureVerified !== undefined) {
    values.push(signatureVerified);
    fields.push(`signature_verified = $${values.length}`);
  }

  if (paidAt !== undefined) {
    values.push(paidAt);
    fields.push(`paid_at = $${values.length}`);
  }

  if (fields.length === 0) {
    return orderId ? getPaymentByOrderId(orderId) : getPaymentByPaymentId(paymentId);
  }

  const whereValue = orderId !== undefined ? orderId : paymentId;
  const whereColumn = orderId !== undefined ? 'razorpay_order_id' : 'razorpay_payment_id';
  values.push(whereValue);
  fields.push(`updated_at = NOW()`);

  const result = await query(
    `UPDATE payments
     SET ${fields.join(', ')}
     WHERE ${whereColumn} = $${values.length}
     RETURNING ${COLUMNS}`,
    values,
  );
  return result.rows[0] || null;
};

const listPaymentsByUser = async (userId, { limit = 50, offset = 0 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM payments
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [userId, limit, offset],
  );
  return result.rows;
};

const listPaymentsAdmin = async ({ userId, status, limit = 50, offset = 0 } = {}) => {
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

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countResult = await query(`SELECT COUNT(*)::int AS total FROM payments ${whereClause}`, values);

  values.push(limit, offset);
  const result = await query(
    `SELECT ${COLUMNS}
     FROM payments
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${values.length - 1} OFFSET $${values.length}`,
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
  updatePaymentStatus,
  listPaymentsByUser,
  listPaymentsAdmin,
};
