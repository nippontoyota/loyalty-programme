// Lot-level point expiry (migration 0006). `allocatePointsFifo` is pure
// and unit-testable on its own; everything below the "DB-aware" marker
// touches Supabase.
//
// Known limitation: lot consumption here is a sequential read-then-write
// from the Node process, not a single atomic SQL statement/stored
// procedure. Fine for the current single-writer batch jobs (TopServ
// sync, the future expiry cron); revisit with a Postgres function
// (`FOR UPDATE` row locks) before this runs concurrently with real-time
// customer-initiated redemption.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface PointsLot {
  id: string;
  customerId: string;
  issuedAt: string;
  expiresAt: string;
  originalPoints: number;
  remainingPoints: number;
  status: 'active' | 'exhausted' | 'expired';
}

export interface LotAllocation {
  lotId: string;
  pointsConsumed: number;
}

export interface AllocationResult {
  allocations: LotAllocation[];
  /** > 0 if the customer's active lots don't cover the requested amount. */
  shortfall: number;
}

/** Earliest-expiring-first, per the brief's own definition of "FIFO" (section 11) —
 * issuance order is not used, expiry order is. */
export function allocatePointsFifo(lots: PointsLot[], pointsNeeded: number): AllocationResult {
  const sorted = lots
    .filter((l) => l.status === 'active' && l.remainingPoints > 0)
    .sort((a, b) => new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime());

  let remaining = pointsNeeded;
  const allocations: LotAllocation[] = [];
  for (const lot of sorted) {
    if (remaining <= 0) break;
    const take = Math.min(lot.remainingPoints, remaining);
    allocations.push({ lotId: lot.id, pointsConsumed: take });
    remaining -= take;
  }
  return { allocations, shortfall: remaining };
}

export function allocatePoints(lots: PointsLot[], pointsNeeded: number, method: string): AllocationResult {
  if (method !== 'FIFO') {
    throw new Error(`Unsupported POINT_ALLOCATION_METHOD '${method}' — only 'FIFO' is implemented.`);
  }
  return allocatePointsFifo(lots, pointsNeeded);
}

// ============================================================
// DB-aware
// ============================================================

interface PointsLotRow {
  id: string;
  customer_id: string;
  issued_at: string;
  expires_at: string;
  original_points: number;
  remaining_points: number;
  status: PointsLot['status'];
}

function mapLotRow(r: PointsLotRow): PointsLot {
  return {
    id: r.id,
    customerId: r.customer_id,
    issuedAt: r.issued_at,
    expiresAt: r.expires_at,
    originalPoints: r.original_points,
    remainingPoints: r.remaining_points,
    status: r.status,
  };
}

/** Creates the points_lots row for a freshly-written 'earning' ledger entry. */
export async function createLotForEarning(
  db: SupabaseClient,
  params: { ledgerEntryId: string; customerId: string; points: number; issuedAt: Date; validityMonths: number }
): Promise<PointsLot> {
  const expiresAt = new Date(params.issuedAt);
  expiresAt.setUTCMonth(expiresAt.getUTCMonth() + params.validityMonths);

  const { data, error } = await db
    .from('points_lots')
    .insert({
      customer_id: params.customerId,
      ledger_entry_id: params.ledgerEntryId,
      issued_at: params.issuedAt.toISOString(),
      expires_at: expiresAt.toISOString(),
      original_points: params.points,
      remaining_points: params.points,
    })
    .select('*')
    .single();
  if (error) throw new Error(`Failed to create points_lots row: ${error.message}`);
  return mapLotRow(data as PointsLotRow);
}

export async function fetchActiveLots(db: SupabaseClient, customerId: string): Promise<PointsLot[]> {
  const { data, error } = await db
    .from('points_lots')
    .select('*')
    .eq('customer_id', customerId)
    .eq('status', 'active')
    .gt('remaining_points', 0);
  if (error) throw new Error(`Failed to fetch points_lots for customer ${customerId}: ${error.message}`);
  return (data as PointsLotRow[]).map(mapLotRow);
}

/**
 * Applies a computed allocation, reducing each lot's remaining_points.
 * Caller is responsible for writing the corresponding points_ledger
 * entry. Each lot is consumed via the `consume_points_lot` Postgres
 * function (migration 0012) — a SELECT ... FOR UPDATE plus an explicit
 * UPDATE inside a single atomic call, not a read-then-write from this
 * process. A null return means the lot's balance changed out from under
 * this allocation (consumed by a concurrent adjustment/expiry between
 * when `allocatePointsFifo` computed this plan and now) — that's a real
 * race, not something to paper over, so this throws rather than
 * silently under-consuming.
 */
export async function applyAllocation(db: SupabaseClient, allocations: LotAllocation[]): Promise<void> {
  for (const alloc of allocations) {
    const { data: newRemaining, error } = await db.rpc('consume_points_lot', {
      p_lot_id: alloc.lotId,
      p_points: alloc.pointsConsumed,
    });
    if (error) throw new Error(`Failed to consume lot ${alloc.lotId}: ${error.message}`);
    if (newRemaining === null) {
      throw new Error(
        `Lot ${alloc.lotId} no longer has ${alloc.pointsConsumed} points available — its balance changed ` +
          `concurrently since this allocation was computed. Re-fetch active lots and retry.`
      );
    }
  }
}
