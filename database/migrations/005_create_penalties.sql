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
