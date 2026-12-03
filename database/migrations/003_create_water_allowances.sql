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
