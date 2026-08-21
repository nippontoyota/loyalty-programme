-- Nippon Toyota Loyalty Program
-- Migration 0008: OTP verification + offers/rewards content.
--
-- otp_codes backs the customer portal's phone-verification login (brief
-- section 4). This build does NOT use Supabase Auth's built-in phone
-- provider directly for OTP delivery — that requires a configured SMS
-- provider account (Twilio/MessageBird/etc.) which doesn't exist yet
-- (user decision: stub OTP delivery for development). Instead: our own
-- OTP is generated/verified against this table (src/lib/auth/otp.ts),
-- and only on successful verification do we mint a real Supabase Auth
-- session (src/lib/auth/session.ts) — so RLS/session machinery is still
-- genuine Supabase Auth underneath, just with a pluggable delivery
-- mechanism (src/lib/notifications/) instead of Supabase's.
--
-- offers/rewards are admin-manageable content for the customer portal's
-- Offers/Rewards pages (brief sections 14-15). Deliberately NOT paired
-- with a `redemptions` table yet — actual redemption stays disabled
-- until system_configuration.REDEMPTION_* is confirmed (migration
-- 0002), so a redemption ledger has nothing real to record. Building it
-- now would mean building against a table nothing exercises, which is
-- exactly what earlier migrations in this repo deliberately avoid.

-- One customer_account per mobile number. src/lib/auth/otp.ts looks up
-- an existing account by this before creating a new one (registerAndMatch,
-- migration 0003, is only for first-time signup) — this constraint is
-- the hard backstop against two concurrent requests both racing past
-- that lookup and creating duplicate accounts for the same mobile.
alter table customer_accounts add column entered_mobile_normalized text
  generated always as (right(regexp_replace(entered_mobile, '[^0-9]', '', 'g'), 10)) stored;
create unique index idx_customer_accounts_entered_mobile_normalized
  on customer_accounts(entered_mobile_normalized);

create table otp_codes (
  id                      uuid primary key default gen_random_uuid(),
  customer_account_id     uuid not null references customer_accounts(id),
  mobile_normalized       text not null,

  code_hash               text not null,     -- scrypt hash, never plaintext
  salt                    text not null,

  expires_at              timestamptz not null,
  attempts                integer not null default 0,
  max_attempts            integer not null default 5,
  consumed_at             timestamptz,

  created_at              timestamptz not null default now()
);

create index idx_otp_codes_account on otp_codes(customer_account_id);
-- Rate-limiting and stale-code lookups both filter by mobile + recency.
create index idx_otp_codes_mobile_created on otp_codes(mobile_normalized, created_at desc);

create table offers (
  id                  uuid primary key default gen_random_uuid(),
  title               text not null,
  description         text not null,
  banner_image_url    text,
  terms               text,

  eligible_tier_id    uuid references loyalty_tiers(id),   -- null = all tiers
  starts_at           timestamptz,
  ends_at             timestamptz,

  status              text not null default 'draft'
                        check (status in ('draft', 'active', 'expired', 'deactivated')),

  created_by          text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index idx_offers_status on offers(status);
create index idx_offers_eligible_tier on offers(eligible_tier_id);

create table rewards (
  id                          uuid primary key default gen_random_uuid(),
  name                        text not null,
  description                 text,

  required_points             integer not null check (required_points > 0),
  cash_value                  numeric,     -- admin reference only; not used in any calculation yet

  eligible_tier_id            uuid references loyalty_tiers(id),   -- null = all tiers
  quantity_available          integer,      -- null = unlimited
  quantity_redeemed           integer not null default 0,

  starts_at                   timestamptz,
  ends_at                     timestamptz,
  terms                       text,

  status                      text not null default 'draft'
                                check (status in ('draft', 'active', 'inactive')),

  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);

create index idx_rewards_status on rewards(status);
create index idx_rewards_eligible_tier on rewards(eligible_tier_id);
