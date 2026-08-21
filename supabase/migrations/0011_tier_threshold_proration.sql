-- Nippon Toyota Loyalty Program
-- Migration 0011: first-year tier threshold proration.
--
-- Business decision confirmed: tier qualification uses a FIXED calendar
-- year (Jan 1 reset), company-wide spend across all showrooms -- not a
-- rolling window (system_configuration.LOYALTY_TIER_PERIOD is updated
-- below from placeholder default to confirmed).
--
-- New requirement: a customer joining partway through the calendar year
-- should not be held to the full annual threshold for months they
-- weren't active. The threshold itself scales down based on months
-- remaining in the calendar year at signup (src/lib/loyalty/tier.ts's
-- monthsRemaining/proratedThreshold), computed once and cached here --
-- never recalculated on later evaluations.
--
-- The Jan 1 "reset to full thresholds" needs no scheduled job or
-- mutation: each row is tagged with the calendar year it applies to
-- (effective_year), and tier.ts only ever applies rows matching the
-- CURRENT year. Once the calendar rolls over, a customer's prior-year
-- override simply stops matching and evaluation falls back to the
-- standard loyalty_tiers thresholds -- proration is a first-partial-
-- year-only adjustment by construction, not by cleanup.

create table customer_tier_threshold_overrides (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references customers(id),
  tier_id           uuid not null references loyalty_tiers(id),
  effective_year    integer not null,
  threshold         numeric not null,
  created_at        timestamptz not null default now(),
  unique (customer_id, tier_id, effective_year)
);

create index idx_customer_tier_threshold_overrides_lookup
  on customer_tier_threshold_overrides(customer_id, effective_year);

update system_configuration
set is_confirmed = true,
    description = 'How qualifying annual spend is windowed. CONFIRMED: fixed calendar year (Jan 1 reset), ' ||
      'company-wide across all showrooms, not a rolling window. First-partial-year joiners get prorated ' ||
      'thresholds instead of the full annual figure -- see customer_tier_threshold_overrides.'
where key = 'LOYALTY_TIER_PERIOD';
