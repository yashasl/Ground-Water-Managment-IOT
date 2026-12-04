-- Prevent concurrent Razorpay orders for the same penalty.
-- Existing duplicate active orders are retained as failed records before the unique index is created.

WITH ranked AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY penalty_id ORDER BY created_at DESC, id) AS position
  FROM payments
  WHERE payment_status IN ('created', 'pending')
)
UPDATE payments
SET payment_status = 'failed',
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id IN (SELECT id FROM ranked WHERE position > 1);

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_active_per_penalty
  ON payments (penalty_id)
  WHERE payment_status IN ('created', 'pending');
