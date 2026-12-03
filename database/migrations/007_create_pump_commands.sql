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
