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
