-- Nippon Toyota Loyalty Program
-- Migration 0005: tier engine — qualification thresholds, multipliers,
-- benefits.
--
-- migration 0001 already has `customers.tier` (text, unpopulated) and
-- `loyalty_rules.default_tier_multiplier` (always 1.0, a no-op stage).
-- This migration adds the actual tier table those stages read from —
-- src/lib/loyalty/tier.ts computes qualifying spend and current tier
-- from these rows, and calculate.ts's existing multiplier stage is
-- wired to look up the real value here instead of the rule's fixed
-- default (see that module for how the two compose).
--
-- Thresholds/multipliers are configurable, per-row data — never an
-- application constant — so the business can change them without a
-- code change. `is_confirmed` mirrors system_configuration's TBD
-- tracking: these three tiers are seeded as confirmed because they were
-- given as explicit current business rules, not placeholders, but any
-- future edit through the admin UI must go through this table (and
-- audit_logs, migration 0007), never a hard-coded constant.
--
-- LOYALTY_TIER_PERIOD (system_configuration, migration 0002) controls
-- how "qualifying annual spend" is windowed — that is NOT confirmed,
-- unlike these threshold values.

create table loyalty_tiers (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null unique,          -- 'Silver' | 'Gold' | 'Platinum' | future tiers
  sort_order                integer not null unique,       -- ascending = higher tier
  annual_spend_threshold    numeric not null,
  multiplier                numeric not null,
  is_confirmed              boolean not null default true,
  active                    boolean not null default true,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);

create table loyalty_tier_benefits (
  id            uuid primary key default gen_random_uuid(),
  tier_id       uuid not null references loyalty_tiers(id),
  benefit       text not null,
  sort_order    integer not null default 0,
  created_at    timestamptz not null default now()
);

create index idx_loyalty_tier_benefits_tier_id on loyalty_tier_benefits(tier_id);

insert into loyalty_tiers (name, sort_order, annual_spend_threshold, multiplier) values
  ('Silver', 1, 15000, 1.0),
  ('Gold', 2, 30000, 1.5),
  ('Platinum', 3, 60000, 2.0);

insert into loyalty_tier_benefits (tier_id, benefit, sort_order)
select loyalty_tiers.id, b.benefit, b.sort_order
from (
  values
    ('Silver', 'Standard earning', 1),
    ('Silver', 'Standard redemption', 2),
    ('Gold', '1.5x points multiplier', 1),
    ('Gold', 'Priority service', 2),
    ('Platinum', '2x points multiplier', 1),
    ('Platinum', 'Free pick-up/drop service', 2),
    ('Platinum', 'Exclusive offers', 3)
) as b(tier_name, benefit, sort_order)
join loyalty_tiers on loyalty_tiers.name = b.tier_name;
