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
