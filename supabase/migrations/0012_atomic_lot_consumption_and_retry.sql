-- Nippon Toyota Loyalty Program
-- Migration 0012: closes two financial-integrity gaps flagged in an
-- earlier code review and left unfixed while later phases were built
-- on top of them (see docs/ARCHITECTURE.md §12).
--
-- 1. LOST-UPDATE RACE in points_lots allocation. src/lib/loyalty/lots.ts
--    (applyAllocation) and expiry.ts (processExpiredLots) both did a
--    plain SELECT, computed a new value in the Node process, then a
--    plain UPDATE — three separate round trips with no lock between
--    them. Two concurrent admin adjustments (or an adjustment racing an
--    expiry run) against the same lot could each read the same starting
--    value and silently lose one write. consume_points_lot and
--    expire_points_lot below replace that with SELECT ... FOR UPDATE
--    (a row lock held for the function's implicit transaction) plus an
--    explicit UPDATE — genuinely atomic, not just "usually fine".
--
-- 2. ORPHANED TRANSACTIONS on earning-calculation failure. src/lib/topserv/sync.ts
--    inserts the `transactions` row, THEN runs the earning calculation.
--    If that calculation throws for any reason after the insert
--    succeeded, the transaction row is left with no ledger/lot entry —
--    and every later sync run's idempotency check
--    ((source_system, external_reference) uniqueness) sees the row
--    already exists and silently skips it as a duplicate, forever.
--    transactions.points_processed_at distinguishes "successfully ran
--    through the earning pipeline to a terminal outcome" (earned,
--    ineligible, or a flagged rule conflict — all real answers) from
--    "never got there" (still null) — sync.ts uses this to retry
--    instead of skip.

create or replace function consume_points_lot(p_lot_id uuid, p_points integer)
returns integer
language plpgsql
as $$
declare
  v_remaining integer;
  v_new integer;
begin
  select remaining_points into v_remaining
  from points_lots
  where id = p_lot_id and status = 'active'
  for update;

  if v_remaining is null or v_remaining < p_points then
    return null;
  end if;

  v_new := v_remaining - p_points;

  update points_lots
  set remaining_points = v_new,
      status = case when v_new = 0 then 'exhausted' else 'active' end,
      updated_at = now()
  where id = p_lot_id;

  return v_new;
end;
$$;

create or replace function expire_points_lot(p_lot_id uuid)
returns integer
language plpgsql
as $$
declare
  v_remaining integer;
begin
  select remaining_points into v_remaining
  from points_lots
  where id = p_lot_id and status = 'active' and remaining_points > 0
  for update;

  if v_remaining is null then
    return null;
  end if;

  update points_lots
  set remaining_points = 0,
      status = 'expired',
      updated_at = now()
  where id = p_lot_id;

  return v_remaining;
end;
$$;

alter table transactions add column points_processed_at timestamptz;

comment on column transactions.points_processed_at is
  'Set once the earning pipeline reaches a terminal outcome for this transaction (earned, ineligible, or a flagged rule conflict). Null means the pipeline never finished for this transaction -- either not attempted yet, or it was attempted and failed partway through. sync.ts retries any existing transaction found with this still null instead of treating it as an already-processed duplicate.';
