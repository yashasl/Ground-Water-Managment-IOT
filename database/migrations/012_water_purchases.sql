-- Prepaid additional-water purchases and Razorpay webhook idempotency.
-- Additive only: existing penalty/payment tables are unchanged.
-- Money is stored as integer paise. Litres are credited only after a payment
-- has been verified server-side (Checkout signature + gateway fetch, or a
-- signed webhook).

CREATE TABLE IF NOT EXISTS water_purchases (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  pack_id TEXT NOT NULL,
  litres NUMERIC NOT NULL,
  amount_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'created',
  signature_verified INTEGER NOT NULL DEFAULT 0,
  credit_source TEXT,
  paid_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT water_purchases_litres_positive CHECK (litres > 0),
  CONSTRAINT water_purchases_amount_positive CHECK (amount_paise > 0),
  CONSTRAINT water_purchases_currency_format CHECK (
    length(currency) = 3
    AND currency = upper(currency)
    AND currency NOT GLOB '*[^A-Z]*'
  ),
  CONSTRAINT water_purchases_status_check CHECK (status IN ('created', 'paid', 'failed')),
  CONSTRAINT water_purchases_signature_verified_boolean CHECK (signature_verified IN (0, 1)),
  CONSTRAINT water_purchases_credit_source_check CHECK (credit_source IS NULL OR credit_source IN ('checkout', 'webhook')),
  CONSTRAINT water_purchases_paid_requires_payment CHECK (
    status <> 'paid' OR (paid_at IS NOT NULL AND razorpay_payment_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_water_purchases_user_created
  ON water_purchases (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_water_purchases_user_status
  ON water_purchases (user_id, status);

CREATE TABLE IF NOT EXISTS razorpay_webhook_events (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  order_id TEXT,
  payment_id TEXT,
  processing_status TEXT NOT NULL DEFAULT 'received',
  error_message TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed_at TEXT,
  CONSTRAINT razorpay_webhook_events_type_not_empty CHECK (length(trim(event_type)) > 0),
  CONSTRAINT razorpay_webhook_events_status_check
    CHECK (processing_status IN ('received', 'processed', 'ignored', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_razorpay_webhook_events_order
  ON razorpay_webhook_events (order_id);
