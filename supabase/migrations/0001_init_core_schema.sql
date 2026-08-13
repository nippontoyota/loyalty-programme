-- Nippon Toyota Loyalty Program
-- Migration 0001: Core schema — customer/vehicle/dealer master data,
-- transactions, loyalty rules, points ledger.
--
-- SCOPE OF THIS MIGRATION (per VP checklist status as of build start):
--   Built:    customers, vehicles, dealers, transactions, loyalty_rules,
--             points_ledger, balance view.
--   Stubbed:  tier_multiplier / campaign_multiplier columns exist on
--             loyalty_rules and are always 1.0 — no tier or campaign
--             tables yet, no qualification logic.
--   Excluded: rewards, redemptions, referrals, repurchase, RBAC/roles,
--             WhatsApp, notifications. Do not build application logic
--             against tables that don't exist yet — this migration
--             intentionally does not create them.
--
-- OPEN AND BLOCKING FOR LATER MIGRATIONS (do not assume values):
--   - VP approval mechanism: role-based (Option A) vs magic-link
--     (Option B) — determines whether `loyalty_rules.approved_by`
--     references a users table row or an external approval-token record.
--     This migration uses a nullable free-text `approved_by_reference`
--     column as a placeholder so neither option is foreclosed.
--   - Branch-scoped vs system-wide customer visibility (#13) — affects
--     RLS policy, not this schema. No RLS policies are written yet.
--   - Redemption discount caps, conversion rates, approval threshold —
--     not modeled here; points_ledger.movement_type already reserves
--     'redemption' as a valid value so the ledger doesn't need to change
--     shape when that phase starts.

create extension if not exists "pgcrypto";

-- ============================================================
-- DEALERS / BRANCHES
-- ============================================================
create table dealers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  branch_code   text not null unique,
  location      text,
  status        text not null default 'active'
                  check (status in ('active', 'inactive')),
  created_at    timestamptz not null default now()
);

-- ============================================================
-- CUSTOMERS
-- ============================================================
create table customers (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null,
  primary_mobile      text not null,
  alternate_mobile    text,
  whatsapp_mobile     text,
  whatsapp_optin      boolean not null default false,
  consent_timestamp   timestamptz,
  consent_source      text,
  status              text not null default 'active'
                        check (status in ('active', 'inactive', 'suspended')),
  home_dealer_id      uuid references dealers(id),
  -- Tier fields exist but are not yet populated by any qualification
  -- logic. Every customer effectively reads as tier = null / standard
  -- until Phase 8 (Tier Management) is built.
  tier                text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index idx_customers_primary_mobile on customers(primary_mobile);
create index idx_customers_whatsapp_mobile on customers(whatsapp_mobile);

-- ============================================================
-- VEHICLES
-- ============================================================
create table vehicles (
  id                  uuid primary key default gen_random_uuid(),
  customer_id         uuid not null references customers(id),
  registration_number text not null unique,
  make                text,
  model               text,
  variant             text,
  purchase_date       date,
  status              text not null default 'active'
                        check (status in ('active', 'sold', 'inactive')),
  created_at          timestamptz not null default now()
);

create index idx_vehicles_customer_id on vehicles(customer_id);

-- ============================================================
-- LOYALTY RULES
-- Every commercial rate is a versioned, time-bound row — never an
-- application constant. See project plan section 2.3 / 2.4.
-- ============================================================
create table loyalty_rules (
  id                    uuid primary key default gen_random_uuid(),
  event_type            text not null,       -- e.g. 'service_billing', 'utrust_exchange'
  department            text,                 -- 'counter' | 'utrust' | 'insurance' | null (applies to all)
  category              text,                 -- e.g. 'tyres', 'lubricants' — null = uncategorized/default
  calculation_type       text not null
                          check (calculation_type in ('rate', 'flat', 'multiplier_only')),

  -- rate-based: points = floor(amount / base_rate)
  base_rate             numeric,              -- e.g. 100 means ₹100 = 1 point
  -- flat-based: points = flat_points, ignores amount
  flat_points            integer,

  min_amount             numeric,
  max_amount              numeric,

  -- Tier and campaign adjustment stages exist in the calculation
  -- pipeline as first-class fields so introducing real tier/campaign
  -- logic later does not require inserting a new stage into a live
  -- pipeline. They are not sourced from any tier/campaign table yet.
  default_tier_multiplier     numeric not null default 1.0,
  default_campaign_multiplier numeric not null default 1.0,

  version                integer not null default 1,
  status                  text not null default 'draft'
                          check (status in ('draft', 'pending_approval', 'approved', 'published', 'retired')),

  effective_from          timestamptz,
  effective_to             timestamptz,

  created_by               text,
  -- Placeholder pending VP-approval-mechanism decision (Option A vs B).
  -- Holds either a users.id (if VP gets a system role) or an opaque
  -- approval-token reference (if magic-link). Do not build logic that
  -- assumes one or the other yet.
  approved_by_reference     text,
  approved_at               timestamptz,
  published_by              text,
  published_at              timestamptz,

  previous_rule_id          uuid references loyalty_rules(id),

  created_at                timestamptz not null default now()
);

create index idx_loyalty_rules_event_type on loyalty_rules(event_type);
create index idx_loyalty_rules_status on loyalty_rules(status);

-- Seed: the one rule this build is allowed to assume — base earning
-- rate, confirmed by VP per conversation, ₹100 = 1 point.
insert into loyalty_rules (
  event_type, department, category, calculation_type,
  base_rate, version, status, effective_from,
  created_by, published_by, published_at
) values (
  'service_billing', null, null, 'rate',
  100, 1, 'published', now(),
  'system_seed', 'system_seed', now()
);

-- ============================================================
-- TRANSACTIONS
-- ============================================================
create table transactions (
  id                  uuid primary key default gen_random_uuid(),
  customer_id         uuid not null references customers(id),
  vehicle_id          uuid references vehicles(id),
  dealer_id           uuid not null references dealers(id),

  department          text not null
                        check (department in ('counter', 'utrust', 'insurance')),
  transaction_type    text not null,   -- 'service_billing', 'parts', 'tyres', 'utrust_exchange', etc.
  category             text,

  amount               numeric not null,
  tax_amount           numeric default 0,

  source_system        text,           -- e.g. 'topserv', 'manual'
  external_reference   text,

  staff_id             text,           -- placeholder until RBAC/users table exists

  status                text not null default 'posted'
                          check (status in ('posted', 'reversed', 'cancelled', 'refunded')),

  occurred_at           timestamptz not null default now(),
  created_at            timestamptz not null default now()
);

create index idx_transactions_customer_id on transactions(customer_id);
create index idx_transactions_dealer_id on transactions(dealer_id);
create index idx_transactions_status on transactions(status);
create unique index idx_transactions_external_reference
  on transactions(source_system, external_reference)
  where external_reference is not null;

-- ============================================================
-- POINTS LEDGER — authoritative. Balance is derived, never stored
-- directly on the customer row. See project plan section 2.2.
-- ============================================================
create table points_ledger (
  id                uuid primary key default gen_random_uuid(),
  customer_id       uuid not null references customers(id),
  transaction_id    uuid references transactions(id),

  -- 'redemption' and 'expiry' are reserved now even though nothing
  -- produces those rows yet, so the ledger's shape doesn't change
  -- when Phase 9 (Redemption) is built.
  movement_type     text not null
                      check (movement_type in ('earning', 'redemption', 'expiry', 'adjustment', 'reversal')),

  points            integer not null,   -- signed: positive = earned, negative = deducted

  rule_id           uuid references loyalty_rules(id),
  rule_version       integer,

  description        text,
  created_at         timestamptz not null default now()
);

create index idx_points_ledger_customer_id on points_ledger(customer_id);
create index idx_points_ledger_transaction_id on points_ledger(transaction_id);

-- Balance is always derived, never stored redundantly.
create view customer_balances as
select
  customer_id,
  sum(points) as balance
from points_ledger
group by customer_id;
