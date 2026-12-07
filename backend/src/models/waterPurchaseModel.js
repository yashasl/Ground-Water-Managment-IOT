const { query } = require('../config/db');

const COLUMNS =
  'id, user_id, pack_id, litres, amount_paise, price_per_litre_paise, currency, razorpay_order_id, razorpay_payment_id, status, signature_verified, credit_source, paid_at, created_at, updated_at';

const runner = (client) => (client ? client.query.bind(client) : query);

const createPurchase = async (
  { userId, packId, litres, amountPaise, pricePerLitrePaise = null, currency, orderId },
  { client } = {},
) => {
  const result = await runner(client)(
    `INSERT INTO water_purchases (user_id, pack_id, litres, amount_paise, price_per_litre_paise, currency, razorpay_order_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     RETURNING ${COLUMNS}`,
    [userId, packId, litres, amountPaise, pricePerLitrePaise, currency, orderId],
  );
  return result.rows[0];
};

const getPurchaseByOrderId = async (orderId, { client } = {}) => {
  const result = await runner(client)(
    `SELECT ${COLUMNS} FROM water_purchases WHERE razorpay_order_id = ? LIMIT 1`,
    [orderId],
  );
  return result.rows[0] || null;
};

const markPurchasePaid = async ({ orderId, paymentId, signatureVerified, creditSource }, { client } = {}) => {
  const result = await runner(client)(
    `UPDATE water_purchases
     SET status = 'paid',
         razorpay_payment_id = ?2,
         signature_verified = ?3,
         credit_source = ?4,
         paid_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE razorpay_order_id = ?1 AND status <> 'paid'
     RETURNING ${COLUMNS}`,
    [orderId, paymentId, signatureVerified, creditSource],
  );
  return result.rows[0] || null;
};

const markPurchaseFailed = async (orderId, { client } = {}) => {
  const result = await runner(client)(
    `UPDATE water_purchases
     SET status = 'failed',
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE razorpay_order_id = ? AND status = 'created'
     RETURNING ${COLUMNS}`,
    [orderId],
  );
  return result.rows[0] || null;
};

const listPurchasesByUser = async (userId, { limit = 50, offset = 0 } = {}) => {
  const result = await query(
    `SELECT ${COLUMNS}
     FROM water_purchases
     WHERE user_id = ?1
     ORDER BY created_at DESC
     LIMIT ?2 OFFSET ?3`,
    [userId, limit, offset],
  );
  return result.rows;
};

const sumCreditedLitres = async (userId, { client } = {}) => {
  const result = await runner(client)(
    `SELECT COALESCE(SUM(litres), 0) AS litres, COUNT(*) AS purchases
     FROM water_purchases
     WHERE user_id = ? AND status = 'paid'`,
    [userId],
  );
  return {
    litres: Number(result.rows[0].litres || 0),
    purchases: Number(result.rows[0].purchases || 0),
  };
};

module.exports = {
  createPurchase,
  getPurchaseByOrderId,
  markPurchasePaid,
  markPurchaseFailed,
  listPurchasesByUser,
  sumCreditedLitres,
};
