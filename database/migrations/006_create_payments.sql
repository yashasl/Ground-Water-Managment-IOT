CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  penalty_id UUID NOT NULL REFERENCES penalties(id) ON DELETE RESTRICT,
  razorpay_order_id VARCHAR(128) NOT NULL,
  razorpay_payment_id VARCHAR(128),
  amount NUMERIC(12, 2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  payment_status VARCHAR(16) NOT NULL DEFAULT 'created',
  signature_verified BOOLEAN NOT NULL DEFAULT FALSE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payments_order_id_unique UNIQUE (razorpay_order_id),
  CONSTRAINT payments_payment_id_unique UNIQUE (razorpay_payment_id),
  CONSTRAINT payments_amount_positive CHECK (amount > 0),
  CONSTRAINT payments_currency_format CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT payments_status_check CHECK (payment_status IN ('created', 'pending', 'paid', 'failed', 'refunded')),
  CONSTRAINT payments_paid_at_requires_success CHECK (payment_status <> 'paid' OR paid_at IS NOT NULL)
);

CREATE INDEX idx_payments_user_created
  ON payments (user_id, created_at DESC);
CREATE INDEX idx_payments_penalty ON payments (penalty_id);
CREATE INDEX idx_payments_status ON payments (payment_status);

DROP TRIGGER IF EXISTS payments_set_updated_at ON payments;
CREATE TRIGGER payments_set_updated_at
BEFORE UPDATE ON payments
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
