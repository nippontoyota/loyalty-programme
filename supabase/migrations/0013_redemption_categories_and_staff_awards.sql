-- Nippon Toyota Loyalty Program
-- Migration 0013: category-capped redemption + staff-awarded bonus points.
--
-- Sourced from Loyalty_Redemption_Plan.xlsx, reviewed and confirmed with
-- the business before this migration was written (see chat history —
-- structured review, two rounds of clarifying questions, explicit
-- "Proceed"). Two distinct features:
--
-- 1. REDEMPTION is entirely staff-mediated, in person, at the showroom
--    — never customer self-service, never a TopServ integration. It's
--    the existing manual-adjustment machinery (src/lib/loyalty/adjust.ts,
--    already built and audited), extended with a category and a
--    server-side cap check. Categories are stored as `rewards` rows
--    (already-existing table) rather than a new table — `required_points`
--    is repurposed as "max points redeemable per redemption event" for
--    these rows, not "cost of a catalog item". Confirmed conversion
--    rate: 1 point = ₹1 (system_configuration.REDEMPTION_CONVERSION_RATE).
--    `points_ledger.movement_type = 'redemption'` was reserved since
--    migration 0001 and is used for the first time here.
--
-- 2. Six new EARNING categories (referrals, insurance policy renewals,
--    repurchase bonuses) are flat-point, NOT tier-multiplied, and have
--    no TopServ or other system data source — they're staff-entered
--    through three new narrow-access admin roles/pages (Sales/Counter,
--    UTRUST, Insurance), confirmed with the business to map as:
--      Sales/Counter: new_car_referral, repurchase_bonus
--      UTRUST:        used_car_referral_trade_in, used_car_referral_retail,
--                     repurchase_trade_in_bonus
--      Insurance:     ntp_to_tp_renewal
--    Idempotency is a free-text reference field per event (confirmed:
--    "for now, this" — no real reference-number system exists yet in
--    UTRUST/Insurance/Sales' own tooling), enforced via a unique
--    (event_type, reference) constraint on staff_awarded_events.

-- ============================================================
-- New admin roles: Sales/Counter, UTRUST, Insurance.
-- Deliberately narrow — each sees only its own award-entry page
-- (enforced in application code, matching migration 0007's existing
-- admin RBAC model; no RLS yet, see that migration's own note).
-- ============================================================

do $$
declare
  v_constraint_name text;
begin
  select con.conname into v_constraint_name
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  where rel.relname = 'admin_users' and con.contype = 'c' and pg_get_constraintdef(con.oid) ilike '%role%';
  execute format('alter table admin_users drop constraint %I', v_constraint_name);
end $$;

alter table admin_users add constraint admin_users_role_check
  check (role in ('SUPER_ADMIN', 'LOYALTY_ADMIN', 'VIEW_ONLY', 'SALES_COUNTER', 'UTRUST', 'INSURANCE'));

-- ============================================================
-- Six new flat-rate earning categories. calculation_type='flat' and
-- computeBasePoints() already support this (src/lib/loyalty/calculate.ts)
-- — no engine change needed for the calculation itself. These are
-- awarded via src/lib/loyalty/staff-award.ts, NOT the transaction/
-- calculatePoints() pipeline (confirmed: no tier multiplier applies to
-- any of these, unlike service_billing), so tier_multiplier/
-- campaign_multiplier columns are irrelevant here but populated with
-- the table's default (1.0) since they're not nullable.
-- ============================================================

insert into loyalty_rules (
  event_type, department, category, calculation_type,
  flat_points, version, status, effective_from,
  created_by, published_by, published_at
) values
  ('new_car_referral', null, null, 'flat', 1000, 1, 'published', now(), 'system_seed', 'system_seed', now()),
  ('used_car_referral_trade_in', 'utrust', null, 'flat', 500, 1, 'published', now(), 'system_seed', 'system_seed', now()),
  ('used_car_referral_retail', 'utrust', null, 'flat', 500, 1, 'published', now(), 'system_seed', 'system_seed', now()),
  ('ntp_to_tp_renewal', 'insurance', null, 'flat', 200, 1, 'published', now(), 'system_seed', 'system_seed', now()),
  ('repurchase_trade_in_bonus', 'utrust', null, 'flat', 1500, 1, 'published', now(), 'system_seed', 'system_seed', now()),
  ('repurchase_bonus', null, null, 'flat', 1000, 1, 'published', now(), 'system_seed', 'system_seed', now());

-- ============================================================
-- Idempotency + audit trail for staff-entered bonus awards. Mirrors
-- transactions' (source_system, external_reference) uniqueness, scoped
-- per event_type since a reference number (whatever the staff has on
-- hand) is only guaranteed unique within its own category, not globally.
-- ============================================================

create table staff_awarded_events (
  id                uuid primary key default gen_random_uuid(),
  event_type        text not null,
  customer_id       uuid not null references customers(id),
  reference         text not null,
  awarded_by        text not null,        -- admin_users.email
  points            integer not null,
  ledger_entry_id   uuid references points_ledger(id),
  created_at        timestamptz not null default now(),
  unique (event_type, reference)
);

create index idx_staff_awarded_events_customer on staff_awarded_events(customer_id);

-- ============================================================
-- Redemption categories, as `rewards` rows. `required_points` here means
-- "max points redeemable per redemption event for this category", not a
-- catalog item's price — reusing the existing table (and its existing
-- admin CRUD UI) rather than introducing a parallel concept, per
-- explicit confirmation this distinction "doesn't matter" given
-- redemption is always staff-applied in person.
--
-- Deliberately excluded (confirmed "for later", not this migration):
-- the seasonal/personalized redemption plan, and the undefined
-- "maximum redemption on two items in a week" rule.
-- ============================================================

insert into rewards (name, description, required_points, status) values
  ('Spare Parts/Accessories', 'Standard cap per transaction', 250, 'active'),
  ('Tyre', 'Standard cap per transaction', 250, 'active'),
  ('Battery', 'Standard cap per transaction', 250, 'active'),
  ('TGloss (Regular)', 'Standard cap per transaction', 250, 'active'),
  ('DIY', 'Standard cap per transaction', 250, 'active'),
  ('Insurance Renewal', 'Base cap for insurance renewal', 250, 'active'),
  ('TGloss (at Insurance Renewal)', 'Elevated cap only when redeemed with insurance renewal', 500, 'active'),
  ('TGLOSS combo works', 'SA can pitch during service', 500, 'active');

-- ============================================================
-- Business decisions confirmed this round.
-- ============================================================

update system_configuration
set value = '1', is_confirmed = true,
    description = 'Points-to-rupee conversion rate. CONFIRMED: 1 point = Rs 1 (Loyalty_Redemption_Plan.xlsx — every redemption category''s rupee cap equals its point cap).'
where key = 'REDEMPTION_CONVERSION_RATE';

update system_configuration
set value = '0', is_confirmed = true,
    description = 'Minimum point balance required before a redemption can be initiated. CONFIRMED: no floor — any positive balance can be redeemed, subject to the per-category cap on the rewards row.'
where key = 'MINIMUM_REDEMPTION_POINTS';

update system_configuration
set is_confirmed = true,
    description = 'Which points lots are consumed first on redemption/expiry. CONFIRMED: FIFO (earliest-expiring first) — now actually exercised, since redemption is live as of this migration.'
where key = 'POINT_ALLOCATION_METHOD';

update system_configuration
set description = 'Superseded by per-category caps on the `rewards` table (migration 0013) — redemption is category-capped (Rs 250 or Rs 500 per event), not a single global percentage-of-bill cap. This key is no longer used.'
where key = 'REDEMPTION_CAP';

update system_configuration
set is_confirmed = true,
    description = 'Superseded by the `rewards` table (migration 0013), which is now the source of truth for which categories accept redemption and their caps. This key is no longer used directly.'
where key = 'REDEMPTION_ELIGIBLE_CATEGORIES';
