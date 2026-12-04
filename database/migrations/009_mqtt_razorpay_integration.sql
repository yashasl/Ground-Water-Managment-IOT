-- MQTT device status fields and historical Razorpay webhook idempotency.
-- SQLite supports one ADD COLUMN operation per ALTER TABLE statement.

ALTER TABLE devices
  ADD COLUMN pump_state TEXT NOT NULL DEFAULT 'unknown'
  CHECK (pump_state IN ('allowed', 'restricted', 'unknown'));

ALTER TABLE devices
  ADD COLUMN firmware_version TEXT;

ALTER TABLE devices
  ADD COLUMN last_error TEXT;

ALTER TABLE devices
  ADD COLUMN last_status TEXT;

CREATE TABLE webhook_events (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  payment_id TEXT,
  order_id TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  processing_status TEXT NOT NULL DEFAULT 'received',
  error_message TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed_at TEXT,
  CONSTRAINT webhook_events_event_type_not_empty CHECK (length(trim(event_type)) > 0),
  CONSTRAINT webhook_events_processing_status_check
    CHECK (processing_status IN ('received', 'processed', 'failed', 'ignored'))
);

CREATE INDEX idx_webhook_events_status
  ON webhook_events (processing_status, received_at DESC);

CREATE INDEX idx_webhook_events_payment
  ON webhook_events (payment_id);
