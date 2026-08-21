-- Nippon Toyota Loyalty Program
-- Migration 0006: lot-level point expiry.
--
-- Brief section 11 requires per-earning-event expiry, not a global
-- "last updated" rule. Every 'earning' points_ledger row (migration
-- 0001) gets exactly one points_lots row here, created alongside it —
-- see src/lib/loyalty/lots.ts. `points_ledger` stays the append-only
-- source of truth for balance (customer_balances view, unchanged);
-- `points_lots` tracks how much of each earning event's points remain
-- unconsumed, for expiry and (once redemption is enabled) allocation.
--
-- Consuming a lot (expiry today; redemption once
-- system_configuration.REDEMPTION_* is confirmed) always writes an
-- offsetting points_ledger row too — remaining_points here must stay
-- reconcilable with sum(points_ledger.points), never drift from it.
-- See src/lib/loyalty/reconcile.ts (added with the reversal work).

create table points_lots (
  id                  uuid primary key default gen_random_uuid(),
  customer_id         uuid not null references customers(id),
  ledger_entry_id     uuid not null references points_ledger(id),

  issued_at           timestamptz not null,
  expires_at          timestamptz not null,

  original_points     integer not null check (original_points > 0),
  remaining_points     integer not null check (remaining_points >= 0),

  status               text not null default 'active'
                         check (status in ('active', 'exhausted', 'expired', 'reversed')),

  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index idx_points_lots_customer_id on points_lots(customer_id);
create index idx_points_lots_expires_at on points_lots(expires_at);
-- Allocation strategy queries active lots ordered by expiry — the
-- brief's stated FIFO definition is "earliest-expiring first"
-- (section 11), which this index serves directly.
create index idx_points_lots_customer_active_expiry
  on points_lots(customer_id, expires_at)
  where status = 'active';

-- Per-customer points breakdown for the dashboard (brief section 6):
-- available, lifetime earned, redeemed, expired. Purely additive to
-- customer_balances (migration 0001) — that view's `balance` still
-- equals available here (sum of all signed ledger movements).
create view customer_points_summary as
select
  customer_id,
  coalesce(sum(points), 0) as available_points,
  coalesce(sum(points) filter (where movement_type = 'earning'), 0) as lifetime_earned_points,
  coalesce(-sum(points) filter (where movement_type = 'redemption'), 0) as redeemed_points,
  coalesce(-sum(points) filter (where movement_type = 'expiry'), 0) as expired_points,
  coalesce(sum(points) filter (where movement_type = 'adjustment'), 0) as adjustment_points,
  coalesce(sum(points) filter (where movement_type = 'reversal'), 0) as reversal_points
from points_ledger
group by customer_id;
