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
