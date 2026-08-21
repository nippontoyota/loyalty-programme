-- Nippon Toyota Loyalty Program
-- Migration 0009: points_ledger.metadata — the earn breakdown.
--
-- The customer-facing points history page (brief section 13) needs to
-- show base points, applied multiplier, and final points per earning
-- event. Until now only the final `points` value and a free-text
-- `description` were stored — the actual multiplier applied at
-- calculation time (which comes from the tier snapshot at that moment,
-- see src/lib/loyalty/tier.ts) was never persisted anywhere, so it
-- couldn't be displayed later or audited. This column closes that gap
-- without touching the ledger's append-only nature or its existing
-- columns.

alter table points_ledger add column metadata jsonb;

comment on column points_ledger.metadata is
  'Structured breakdown for display/audit, e.g. {"basePoints":118,"tierMultiplier":1.5,"campaignMultiplier":1.0} for an earning entry. Null for movement types that have no breakdown (adjustment, reversal, expiry).';
