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
