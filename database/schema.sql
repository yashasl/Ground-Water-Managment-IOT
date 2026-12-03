-- Groundwater Management System
-- Complete PostgreSQL schema. Run migrations for incremental setup.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  phone VARCHAR(20),
  address TEXT,
  role VARCHAR(16) NOT NULL DEFAULT 'user',
  account_status VARCHAR(16) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_name_length CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
  CONSTRAINT users_email_format CHECK (position('@' in email) > 1),
  CONSTRAINT users_phone_format CHECK (phone IS NULL OR phone ~ '^[+]?[0-9 -]{7,20}$'),
  CONSTRAINT users_role_check CHECK (role IN ('admin', 'user')),
  CONSTRAINT users_account_status_check CHECK (account_status IN ('active', 'inactive', 'suspended'))
);

CREATE INDEX idx_users_role ON users (role);
CREATE INDEX idx_users_account_status ON users (account_status);
CREATE INDEX idx_users_created_at ON users (created_at DESC);

DROP TRIGGER IF EXISTS users_set_updated_at ON users;
CREATE TRIGGER users_set_updated_at
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TABLE devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  device_name VARCHAR(120) NOT NULL,
  device_identifier VARCHAR(64) NOT NULL,
  mqtt_client_id VARCHAR(128),
  connection_status VARCHAR(16) NOT NULL DEFAULT 'offline',
  last_seen TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT devices_device_name_length CHECK (char_length(trim(device_name)) BETWEEN 2 AND 120),
  CONSTRAINT devices_device_identifier_format CHECK (device_identifier ~ '^[A-Za-z0-9_-]{3,64}$'),
  CONSTRAINT devices_device_identifier_unique UNIQUE (device_identifier),
  CONSTRAINT devices_mqtt_client_id_unique UNIQUE (mqtt_client_id),
  CONSTRAINT devices_connection_status_check CHECK (connection_status IN ('online', 'offline', 'unknown'))
);

CREATE INDEX idx_devices_user_id ON devices (user_id);
CREATE INDEX idx_devices_connection_status ON devices (connection_status);
CREATE INDEX idx_devices_last_seen ON devices (last_seen DESC);

DROP TRIGGER IF EXISTS devices_set_updated_at ON devices;
CREATE TRIGGER devices_set_updated_at
BEFORE UPDATE ON devices
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TABLE water_allowances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  monthly_allowance_litres NUMERIC(12, 2) NOT NULL,
  penalty_rate_per_litre NUMERIC(10, 4) NOT NULL DEFAULT 0.05,
  warning_threshold_percent NUMERIC(5, 2) NOT NULL DEFAULT 80.00,
  effective_month SMALLINT NOT NULL,
  effective_year SMALLINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT water_allowances_allowance_positive CHECK (monthly_allowance_litres > 0),
  CONSTRAINT water_allowances_penalty_rate_non_negative CHECK (penalty_rate_per_litre >= 0),
  CONSTRAINT water_allowances_warning_threshold_range CHECK (warning_threshold_percent BETWEEN 0 AND 100),
  CONSTRAINT water_allowances_effective_month_range CHECK (effective_month BETWEEN 1 AND 12),
  CONSTRAINT water_allowances_effective_year_range CHECK (effective_year BETWEEN 2000 AND 2100),
  CONSTRAINT water_allowances_user_period_unique UNIQUE (user_id, effective_year, effective_month)
);

CREATE INDEX idx_water_allowances_user_period
  ON water_allowances (user_id, effective_year DESC, effective_month DESC);

DROP TRIGGER IF EXISTS water_allowances_set_updated_at ON water_allowances;
CREATE TRIGGER water_allowances_set_updated_at
BEFORE UPDATE ON water_allowances
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TABLE water_readings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_id VARCHAR(128) NOT NULL,
  sequence_number BIGINT,
  delta_litres NUMERIC(12, 3) NOT NULL,
  cumulative_litres NUMERIC(14, 3),
  device_timestamp TIMESTAMPTZ,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT water_readings_event_id_unique UNIQUE (event_id),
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
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  allowance_id UUID NOT NULL REFERENCES water_allowances(id) ON DELETE RESTRICT,
  billing_month SMALLINT NOT NULL,
  billing_year SMALLINT NOT NULL,
  allowed_litres NUMERIC(12, 2) NOT NULL,
  consumed_litres NUMERIC(12, 2) NOT NULL,
  excess_litres NUMERIC(12, 2) NOT NULL,
  penalty_rate NUMERIC(10, 4) NOT NULL,
  penalty_amount NUMERIC(12, 2) NOT NULL,
  payment_status VARCHAR(16) NOT NULL DEFAULT 'unpaid',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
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

DROP TRIGGER IF EXISTS penalties_set_updated_at ON penalties;
CREATE TRIGGER penalties_set_updated_at
BEFORE UPDATE ON penalties
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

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

CREATE TABLE pump_commands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id UUID NOT NULL REFERENCES devices(id) ON DELETE RESTRICT,
  command_id VARCHAR(128) NOT NULL,
  authorized BOOLEAN NOT NULL,
  reason VARCHAR(80) NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  acknowledged_at TIMESTAMPTZ,
  acknowledgement_status VARCHAR(16) NOT NULL DEFAULT 'pending',
  CONSTRAINT pump_commands_command_id_unique UNIQUE (command_id),
  CONSTRAINT pump_commands_expiry_after_issue CHECK (expires_at > issued_at),
  CONSTRAINT pump_commands_reason_not_empty CHECK (char_length(trim(reason)) > 0),
  CONSTRAINT pump_commands_ack_status_check CHECK (acknowledgement_status IN ('pending', 'acknowledged', 'expired', 'failed'))
);

CREATE INDEX idx_pump_commands_device_issued
  ON pump_commands (device_id, issued_at DESC);
CREATE INDEX idx_pump_commands_ack_status
  ON pump_commands (acknowledgement_status);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT audit_logs_action_not_empty CHECK (char_length(trim(action)) > 0),
  CONSTRAINT audit_logs_entity_type_not_empty CHECK (char_length(trim(entity_type)) > 0)
);

CREATE INDEX idx_audit_logs_user_created
  ON audit_logs (user_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity
  ON audit_logs (entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at
  ON audit_logs (created_at DESC);
