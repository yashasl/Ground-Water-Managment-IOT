-- Per-litre pricing for additional-water purchases (owner decision
-- 2026-12-07: INR 2 per litre, any quantity). Records the price that applied
-- to each order so later price changes do not alter history. Additive only.
ALTER TABLE water_purchases ADD COLUMN price_per_litre_paise INTEGER
  CHECK (price_per_litre_paise IS NULL OR price_per_litre_paise > 0);
