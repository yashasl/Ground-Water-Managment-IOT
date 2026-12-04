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
