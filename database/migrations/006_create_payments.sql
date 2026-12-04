CREATE TABLE payments (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  penalty_id TEXT NOT NULL REFERENCES penalties(id) ON DELETE RESTRICT,
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  amount NUMERIC NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  payment_status TEXT NOT NULL DEFAULT 'created',
  signature_verified INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT payments_amount_positive CHECK (amount > 0),
  CONSTRAINT payments_currency_format CHECK (
    length(currency) = 3
    AND currency = upper(currency)
    AND currency NOT GLOB '*[^A-Z]*'
  ),
  CONSTRAINT payments_status_check CHECK (payment_status IN ('created', 'pending', 'paid', 'failed', 'refunded')),
  CONSTRAINT payments_signature_verified_boolean CHECK (signature_verified IN (0, 1)),
  CONSTRAINT payments_paid_at_requires_success CHECK (payment_status <> 'paid' OR paid_at IS NOT NULL)
);

CREATE INDEX idx_payments_user_created
  ON payments (user_id, created_at DESC);
CREATE INDEX idx_payments_penalty ON payments (penalty_id);
CREATE INDEX idx_payments_status ON payments (payment_status);
