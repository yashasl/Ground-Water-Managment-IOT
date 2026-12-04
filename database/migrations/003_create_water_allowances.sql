CREATE TABLE water_allowances (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  monthly_allowance_litres NUMERIC NOT NULL,
  penalty_rate_per_litre NUMERIC NOT NULL DEFAULT 0.05,
  warning_threshold_percent NUMERIC NOT NULL DEFAULT 80.00,
  effective_month INTEGER NOT NULL,
  effective_year INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CONSTRAINT water_allowances_allowance_positive CHECK (monthly_allowance_litres > 0),
  CONSTRAINT water_allowances_penalty_rate_non_negative CHECK (penalty_rate_per_litre >= 0),
  CONSTRAINT water_allowances_warning_threshold_range CHECK (warning_threshold_percent BETWEEN 0 AND 100),
  CONSTRAINT water_allowances_effective_month_range CHECK (effective_month BETWEEN 1 AND 12),
  CONSTRAINT water_allowances_effective_year_range CHECK (effective_year BETWEEN 2000 AND 2100),
  CONSTRAINT water_allowances_user_period_unique UNIQUE (user_id, effective_year, effective_month)
);

CREATE INDEX idx_water_allowances_user_period
  ON water_allowances (user_id, effective_year DESC, effective_month DESC);
