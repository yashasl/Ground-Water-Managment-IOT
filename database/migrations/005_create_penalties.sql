CREATE TABLE penalties (
  id TEXT NOT NULL PRIMARY KEY DEFAULT (lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', (abs(random()) % 4) + 1, 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  allowance_id TEXT NOT NULL REFERENCES water_allowances(id) ON DELETE RESTRICT,
  billing_month INTEGER NOT NULL,
  billing_year INTEGER NOT NULL,
  allowed_litres NUMERIC NOT NULL,
  consumed_litres NUMERIC NOT NULL,
  excess_litres NUMERIC NOT NULL,
  penalty_rate NUMERIC NOT NULL,
  penalty_amount NUMERIC NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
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
