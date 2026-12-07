-- Groundwater Management System
-- Complete SQLite schema. Requires SQLite 3.35+ (RETURNING support).
-- Run migrations for incremental setup.
-- Connection setup (WAL, foreign keys, busy timeout) is applied by the backend
-- database layer and database scripts.

CREATE TABLE users (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone TEXT,
  address TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  account_status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT users_name_length CHECK (length(trim(name)) BETWEEN 2 AND 120),
  CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
  CONSTRAINT users_email_format CHECK (instr(email, '@') > 1),
  CONSTRAINT users_phone_format CHECK (
    phone IS NULL OR (
      length(phone) BETWEEN 7 AND 20
      AND phone NOT GLOB '*[^0-9 +-]*'
    )
  ),
  CONSTRAINT users_role_check CHECK (role IN ('admin', 'user')),
  CONSTRAINT users_account_status_check CHECK (account_status IN ('active', 'inactive', 'suspended'))
);

CREATE INDEX idx_users_role ON users (role);
CREATE INDEX idx_users_account_status ON users (account_status);
CREATE INDEX idx_users_created_at ON users (created_at DESC);

CREATE TABLE devices (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  device_name TEXT NOT NULL,
  device_identifier TEXT NOT NULL UNIQUE,
  mqtt_client_id TEXT UNIQUE,
  connection_status TEXT NOT NULL DEFAULT 'offline',
  pump_state TEXT NOT NULL DEFAULT 'unknown',
  firmware_version TEXT,
  last_error TEXT,
  last_status TEXT,
  last_seen TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT devices_device_name_length CHECK (length(trim(device_name)) BETWEEN 2 AND 120),
  CONSTRAINT devices_device_identifier_format CHECK (
    length(device_identifier) BETWEEN 3 AND 64
    AND device_identifier NOT GLOB '*[^A-Za-z0-9_-]*'
  ),
  CONSTRAINT devices_connection_status_check CHECK (connection_status IN ('online', 'offline', 'unknown')),
  CONSTRAINT devices_pump_state_check CHECK (pump_state IN ('allowed', 'restricted', 'unknown'))
);

CREATE INDEX idx_devices_user_id ON devices (user_id);
CREATE INDEX idx_devices_connection_status ON devices (connection_status);
CREATE INDEX idx_devices_last_seen ON devices (last_seen DESC);

CREATE TABLE water_allowances (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  monthly_allowance_litres NUMERIC NOT NULL,
  penalty_rate_per_litre NUMERIC NOT NULL DEFAULT 0.05,
  warning_threshold_percent NUMERIC NOT NULL DEFAULT 80.00,
  effective_month INTEGER NOT NULL,
  effective_year INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT water_allowances_allowance_positive CHECK (monthly_allowance_litres > 0),
  CONSTRAINT water_allowances_penalty_rate_non_negative CHECK (penalty_rate_per_litre >= 0),
  CONSTRAINT water_allowances_warning_threshold_range CHECK (warning_threshold_percent BETWEEN 0 AND 100),
  CONSTRAINT water_allowances_effective_month_range CHECK (effective_month BETWEEN 1 AND 12),
  CONSTRAINT water_allowances_effective_year_range CHECK (effective_year BETWEEN 2000 AND 2100),
  CONSTRAINT water_allowances_user_period_unique UNIQUE (user_id, effective_year, effective_month)
);

CREATE INDEX idx_water_allowances_user_period
  ON water_allowances (user_id, effective_year DESC, effective_month DESC);

CREATE TABLE water_readings (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE RESTRICT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_id TEXT NOT NULL UNIQUE,
  sequence_number INTEGER,
  delta_litres NUMERIC NOT NULL,
  cumulative_litres NUMERIC,
  device_timestamp TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT water_readings_delta_non_negative CHECK (delta_litres >= 0),
  CONSTRAINT water_readings_cumulative_non_negative CHECK (cumulative_litres IS NULL OR cumulative_litres >= 0),
  CONSTRAINT water_readings_sequence_non_negative CHECK (sequence_number IS NULL OR sequence_number >= 0)
);

CREATE INDEX idx_water_readings_device_received
  ON water_readings (device_id, received_at DESC);
CREATE INDEX idx_water_readings_user_received
  ON water_readings (user_id, received_at DESC);
CREATE INDEX idx_water_readings_device_sequence
  ON water_readings (device_id, sequence_number);

CREATE TABLE penalties (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  allowance_id TEXT NOT NULL REFERENCES water_allowances(id) ON DELETE RESTRICT,
  billing_month INTEGER NOT NULL,
  billing_year INTEGER NOT NULL,
  allowed_litres NUMERIC NOT NULL,
  consumed_litres NUMERIC NOT NULL,
  excess_litres NUMERIC NOT NULL,
  penalty_rate NUMERIC NOT NULL,
  penalty_amount NUMERIC NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT penalties_billing_month_range CHECK (billing_month BETWEEN 1 AND 12),
  CONSTRAINT penalties_billing_year_range CHECK (billing_year BETWEEN 2000 AND 2100),
  CONSTRAINT penalties_allowed_litres_non_negative CHECK (allowed_litres >= 0),
  CONSTRAINT penalties_consumed_litres_non_negative CHECK (consumed_litres >= 0),
  CONSTRAINT penalties_excess_litres_non_negative CHECK (excess_litres >= 0),
  CONSTRAINT penalties_penalty_rate_non_negative CHECK (penalty_rate >= 0),
  CONSTRAINT penalties_penalty_amount_non_negative CHECK (penalty_amount >= 0),
  CONSTRAINT penalties_payment_status_check CHECK (payment_status IN ('unpaid', 'paid', 'waived')),
  CONSTRAINT penalties_user_period_unique UNIQUE (user_id, billing_year, billing_month)
);

CREATE INDEX idx_penalties_user_status
  ON penalties (user_id, payment_status);
CREATE INDEX idx_penalties_period
  ON penalties (billing_year DESC, billing_month DESC);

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
CREATE UNIQUE INDEX idx_payments_one_active_per_penalty
  ON payments (penalty_id)
  WHERE payment_status IN ('created', 'pending');

CREATE TABLE pump_commands (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  device_id TEXT NOT NULL REFERENCES devices(id) ON DELETE RESTRICT,
  command_id TEXT NOT NULL UNIQUE,
  authorized INTEGER NOT NULL,
  reason TEXT NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL,
  acknowledged_at TEXT,
  acknowledgement_status TEXT NOT NULL DEFAULT 'pending',
  CONSTRAINT pump_commands_authorized_boolean CHECK (authorized IN (0, 1)),
  CONSTRAINT pump_commands_expiry_after_issue CHECK (expires_at > issued_at),
  CONSTRAINT pump_commands_reason_not_empty CHECK (length(trim(reason)) > 0),
  CONSTRAINT pump_commands_ack_status_check CHECK (acknowledgement_status IN ('pending', 'acknowledged', 'expired', 'failed'))
);

CREATE INDEX idx_pump_commands_device_issued
  ON pump_commands (device_id, issued_at DESC);
CREATE INDEX idx_pump_commands_ack_status
  ON pump_commands (acknowledgement_status);

CREATE TABLE audit_logs (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT audit_logs_action_not_empty CHECK (length(trim(action)) > 0),
  CONSTRAINT audit_logs_entity_type_not_empty CHECK (length(trim(entity_type)) > 0)
);

CREATE INDEX idx_audit_logs_user_created
  ON audit_logs (user_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity
  ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at
  ON audit_logs (created_at DESC);

-- Added by migration 012_water_purchases.sql
CREATE TABLE IF NOT EXISTS water_purchases (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  pack_id TEXT NOT NULL,
  litres NUMERIC NOT NULL,
  amount_paise INTEGER NOT NULL,
  -- Added by migration 013 (price recorded per order).
  price_per_litre_paise INTEGER CHECK (price_per_litre_paise IS NULL OR price_per_litre_paise > 0),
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
