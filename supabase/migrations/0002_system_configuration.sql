-- Nippon Toyota Loyalty Program
-- Migration 0002: system-wide configuration store.
--
-- Rates that are already versioned/approvable live in `loyalty_rules`
-- (migration 0001) — this table does NOT duplicate that authority. It
-- holds the cross-cutting toggles the brief requires to stay
-- configurable rather than hard-coded in application code: tier period
-- definition, point validity window, redemption allocation strategy,
-- which TopServ field counts as the loyalty-eligible amount, and the
-- redemption parameters the business has not yet finalized.
--
-- `is_confirmed = false` marks a row as a placeholder default, not a
-- business decision on record. Application code that reads a
-- non-confirmed value for something consequential (e.g. redemption)
-- must treat it the same way calculate.ts treats "no matching rule" —
-- refuse and say why, not silently use the placeholder. See
-- src/lib/config/store.ts.

create table system_configuration (
  key           text primary key,
  value         jsonb,                -- null = not yet set (TBD)
  value_type    text not null
                  check (value_type in ('string', 'number', 'boolean', 'date', 'string_array')),
  description   text not null,
  is_confirmed  boolean not null default true,
  updated_by    text,
  updated_at    timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

-- ============================================================
-- Seed values. Only POINT_VALIDITY_MONTHS and
-- TOPSERV_ELIGIBLE_AMOUNT_SOURCE are on record as confirmed business
-- decisions as of this build. Everything else is a working default,
-- flagged is_confirmed = false, so the admin config UI (Phase 4) can
-- surface exactly which rules are still placeholders per the brief's
-- "CONFIRMED vs TBD" requirement (section 46).
-- ============================================================

insert into system_configuration (key, value, value_type, description, is_confirmed) values

('POINT_VALIDITY_MONTHS', '24', 'number',
 'Months from issuance until an earned points lot expires. Confirmed business rule.',
 true),

('TOPSERV_ELIGIBLE_AMOUNT_SOURCE', '"ssrv246_financial_report:Total Invoice Amt Before Round Off"', 'string',
 'Which normalized TopServ field is the loyalty-eligible, tax-inclusive billed amount. ' ||
 'Financial Report and Cost-and-Sale Report disagree on this figure (see src/lib/topserv/cost-and-sale-report.ts) ' ||
 '— Financial Report''s invoice-level, tax-inclusive total was chosen as authoritative for this build.',
 true),

('LOYALTY_PROGRAM_START_DATE', to_jsonb(now()::date), 'date',
 'Historical TopServ transactions before this date are never backfilled into the ledger, regardless of eligibility. ' ||
 'Defaulted to the migration date (no retroactive point-awarding) because no program start date has been confirmed. ' ||
 'Business must explicitly move this earlier to enable historical backfill.',
 false),

('LOYALTY_TIER_PERIOD', '"calendar_year"', 'string',
 'How qualifying annual spend is windowed: calendar_year | rolling_12_months | anniversary_year. ' ||
 'Brief explicitly requires this NOT be hard-coded (section 9); no confirmation on record yet.',
 false),

('POINT_ALLOCATION_METHOD', '"FIFO"', 'string',
 'Which points lots are consumed first on redemption/expiry. FIFO (earliest-expiring first) is the brief''s stated ' ||
 'preference (section 11) but redemption itself is not yet enabled, so this has not been exercised in production.',
 false),

('REDEMPTION_CONVERSION_RATE', 'null', 'number',
 'Points-to-rupee conversion rate. Not finalized — redemption must stay disabled until this is set (section 15/39).',
 false),

('REDEMPTION_CAP', 'null', 'number',
 'Maximum percentage of a bill payable via redeemed points. Not finalized.',
 false),

('MINIMUM_REDEMPTION_POINTS', 'null', 'number',
 'Minimum point balance required before a redemption can be initiated. Not finalized.',
 false),

('REDEMPTION_ELIGIBLE_CATEGORIES', 'null', 'string_array',
 'Which service/product categories accept point redemption. Not finalized.',
 false);
