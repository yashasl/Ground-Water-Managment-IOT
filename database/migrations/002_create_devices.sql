CREATE TABLE devices (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  device_name TEXT NOT NULL,
  device_identifier TEXT NOT NULL UNIQUE,
  mqtt_client_id TEXT UNIQUE,
  connection_status TEXT NOT NULL DEFAULT 'offline',
  last_seen TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT devices_device_name_length CHECK (length(trim(device_name)) BETWEEN 2 AND 120),
  CONSTRAINT devices_device_identifier_format CHECK (
    length(device_identifier) BETWEEN 3 AND 64
    AND device_identifier NOT GLOB '*[^A-Za-z0-9_-]*'
  ),
  CONSTRAINT devices_connection_status_check CHECK (connection_status IN ('online', 'offline', 'unknown'))
);

CREATE INDEX idx_devices_user_id ON devices (user_id);
CREATE INDEX idx_devices_connection_status ON devices (connection_status);
CREATE INDEX idx_devices_last_seen ON devices (last_seen DESC);
