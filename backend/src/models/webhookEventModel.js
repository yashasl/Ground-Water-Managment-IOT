const { query, isUniqueConstraintError } = require('../config/db');

const COLUMNS =
  'id, event_id, event_type, order_id, payment_id, processing_status, error_message, received_at, processed_at';

// Returns null when the event ID was already recorded (duplicate delivery).
const recordEvent = async ({ eventId, eventType, orderId, paymentId }) => {
  try {
    const result = await query(
      `INSERT INTO razorpay_webhook_events (event_id, event_type, order_id, payment_id)
       VALUES (?, ?, ?, ?)
       RETURNING ${COLUMNS}`,
      [eventId, eventType, orderId, paymentId],
    );
    return result.rows[0];
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return null;
    }
    throw error;
  }
};

const getEvent = async (eventId) => {
  const result = await query(`SELECT ${COLUMNS} FROM razorpay_webhook_events WHERE event_id = ? LIMIT 1`, [
    eventId,
  ]);
  return result.rows[0] || null;
};

const finishEvent = async (eventId, { status, errorMessage = null }) => {
  const result = await query(
    `UPDATE razorpay_webhook_events
     SET processing_status = ?2,
         error_message = ?3,
         processed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE event_id = ?1
     RETURNING ${COLUMNS}`,
    [eventId, status, errorMessage ? String(errorMessage).slice(0, 500) : null],
  );
  return result.rows[0] || null;
};

module.exports = {
  recordEvent,
  getEvent,
  finishEvent,
};
