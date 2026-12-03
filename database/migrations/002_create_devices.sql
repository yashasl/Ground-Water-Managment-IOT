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
