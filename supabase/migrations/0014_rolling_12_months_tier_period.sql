-- Nippon Toyota Loyalty Program
-- Migration 0014: reverses migration 0011 — business has now decided
-- AGAINST the fixed calendar-year tier period, in favor of a rolling
-- 12-month window instead.
--
-- A rolling window is personalized per customer by construction (it's
-- always "the last 12 months from today," for everyone, regardless of
-- when they joined) -- it never needs the first-year proration that
-- calendar_year required. customer_tier_threshold_overrides and its
-- supporting functions (monthsRemaining/proratedThreshold/
-- applyTierThresholdOverrides in src/lib/loyalty/tier.ts) are dead code
-- under this rule and have been removed from the application; this
-- migration removes the now-orphaned table itself.

drop table if exists customer_tier_threshold_overrides;

update system_configuration
set value = '"rolling_12_months"',
    is_confirmed = true,
    description = 'How qualifying annual spend is windowed. CONFIRMED: rolling 12 months from today, ' ||
      'company-wide across all showrooms -- supersedes the earlier calendar_year decision (migration 0011). ' ||
      'Personalized per customer by construction, so no first-year proration is needed.'
where key = 'LOYALTY_TIER_PERIOD';
