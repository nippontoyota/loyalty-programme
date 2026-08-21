-- Nippon Toyota Loyalty Program
-- Migration 0003: customer signup identity + matching review queue.
--
-- Per the brief section 3: name-only matching against `customers` is
-- explicitly disallowed as the sole signal. Matching logic itself lives
-- in src/lib/customer-matching/ (not here) so it can be swapped for a
-- stronger identifier later without a schema change. This migration
-- only adds the tables that logic reads/writes:
--
--   customer_accounts     — one row per loyalty signup (name + mobile
--                            entered at registration), linked to
--                            `customers` once matching resolves. Also
--                            the row `auth_user_id` (Supabase Auth)
--                            attaches to — see Phase 3.
--   customer_match_reviews — queue for signups the matcher would not
--                            safely auto-link (0 confident matches on a
--                            multi-candidate mobile, or a name-similarity
--                            score too low to trust). Never auto-resolved.
--
-- A customer_account with customer_id = null is not an error state —
-- it means either matching is still pending review, or genuinely no
-- existing Nippon customer record exists yet (brand-new customer),
-- which the matcher auto-resolves by creating a new `customers` row
-- (see src/lib/customer-matching/service.ts).

-- Normalized (last-10-digit) mobile columns for matching lookups.
-- Generated/stored so index lookups don't need to normalize at query
-- time and stay correct if primary_mobile's format varies (with/without
-- '+91', leading 0, spaces) across legacy CRM records.
alter table customers add column primary_mobile_normalized text
  generated always as (right(regexp_replace(primary_mobile, '[^0-9]', '', 'g'), 10)) stored;

alter table customers add column alternate_mobile_normalized text
  generated always as (
    case when alternate_mobile is null then null
         else right(regexp_replace(alternate_mobile, '[^0-9]', '', 'g'), 10) end
  ) stored;

alter table customers add column whatsapp_mobile_normalized text
  generated always as (
    case when whatsapp_mobile is null then null
         else right(regexp_replace(whatsapp_mobile, '[^0-9]', '', 'g'), 10) end
  ) stored;

create index idx_customers_primary_mobile_normalized on customers(primary_mobile_normalized);
create index idx_customers_alternate_mobile_normalized on customers(alternate_mobile_normalized);
create index idx_customers_whatsapp_mobile_normalized on customers(whatsapp_mobile_normalized);

create table customer_accounts (
  id                  uuid primary key default gen_random_uuid(),

  -- As entered at signup — kept even after matching, since it's what
  -- the customer typed, distinct from customers.name on the matched
  -- record (which may be the legacy CRM's spelling).
  entered_name        text not null,
  entered_mobile      text not null,

  customer_id         uuid references customers(id),

  match_status        text not null default 'pending'
                        check (match_status in ('pending', 'matched', 'new_customer', 'pending_review')),
  match_confidence    numeric,     -- name-similarity score at match time, 0..1; null until evaluated
  matched_at          timestamptz,

  -- Supabase Auth identity. Nullable until OTP verification completes
  -- (Phase 3) — a customer_account can exist mid-signup before auth is
  -- established.
  auth_user_id        uuid unique,

  status               text not null default 'active'
                         check (status in ('active', 'suspended')),

  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index idx_customer_accounts_customer_id on customer_accounts(customer_id);
create index idx_customer_accounts_entered_mobile on customer_accounts(entered_mobile);
create unique index idx_customer_accounts_auth_user_id on customer_accounts(auth_user_id) where auth_user_id is not null;

create table customer_match_reviews (
  id                    uuid primary key default gen_random_uuid(),
  customer_account_id   uuid not null references customer_accounts(id),

  candidate_customer_ids  uuid[] not null,
  reason                  text not null,   -- e.g. 'multiple mobile matches', 'low name-similarity on single match'

  status                  text not null default 'pending'
                            check (status in ('pending', 'resolved_matched', 'resolved_new_customer', 'resolved_rejected')),
  resolved_customer_id    uuid references customers(id),
  resolved_by             text,
  resolved_at             timestamptz,
  resolution_note         text,

  created_at              timestamptz not null default now()
);

create index idx_customer_match_reviews_status on customer_match_reviews(status);
create index idx_customer_match_reviews_account_id on customer_match_reviews(customer_account_id);
