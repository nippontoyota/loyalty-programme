// Manual admin point adjustments (brief section 24). Every call is
// audited — this is the only way points_ledger gets an 'adjustment'
// row; there is no direct-write path from the admin API.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../config';
import { writeAuditLog } from '../audit';
import { allocatePoints, applyAllocation, createLotForEarning, fetchActiveLots } from './lots';

export interface AdjustPointsParams {
  customerId: string;
  points: number;        // signed: positive = add, negative = remove
  reason: string;         // required — never optional, see brief section 24
  adminActor: string;     // admin_users.email
  reference?: string;
}

export interface AdjustPointsResult {
  ledgerEntryId: string;
  points: number;
  /** > 0 if a negative adjustment exceeded the customer's active (non-expired) lot balance —
   * the ledger entry is still written (admin override authority), but lot-level tracking
   * couldn't fully account for it. Surface this to the admin UI. */
  unallocatedShortfall: number;
}

export async function adjustPoints(
  db: SupabaseClient,
  config: ConfigStore,
  params: AdjustPointsParams
): Promise<AdjustPointsResult> {
  if (!params.reason.trim()) {
    throw new Error('Manual point adjustments require a non-empty reason.');
  }
  if (params.points === 0) {
    throw new Error('Adjustment points cannot be zero.');
  }

  const { data: entry, error } = await db
    .from('points_ledger')
    .insert({
      customer_id: params.customerId,
      transaction_id: null,
      movement_type: 'adjustment',
      points: params.points,
      rule_id: null,
      rule_version: null,
      description: `Manual adjustment by ${params.adminActor}${params.reference ? ` (ref: ${params.reference})` : ''}: ${params.reason}`,
    })
    .select('id')
    .single();
  if (error) throw new Error(`Failed to write adjustment ledger entry: ${error.message}`);

  let unallocatedShortfall = 0;

  if (params.points > 0) {
    const validityMonths = config.getWithDefault<number>('POINT_VALIDITY_MONTHS', 'number');
    await createLotForEarning(db, {
      ledgerEntryId: entry.id,
      customerId: params.customerId,
      points: params.points,
      issuedAt: new Date(),
      validityMonths,
    });
  } else {
    const method = config.getWithDefault<string>('POINT_ALLOCATION_METHOD', 'string');
    const activeLots = await fetchActiveLots(db, params.customerId);
    const allocation = allocatePoints(activeLots, -params.points, method);
    if (allocation.allocations.length > 0) {
      await applyAllocation(db, allocation.allocations);
    }
    unallocatedShortfall = allocation.shortfall;
  }

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: params.adminActor,
    action: params.points > 0 ? 'points.adjust.add' : 'points.adjust.remove',
    entityType: 'points_ledger',
    entityId: entry.id,
    after: { customerId: params.customerId, points: params.points, reference: params.reference ?? null },
    reason: params.reason,
  });

  return { ledgerEntryId: entry.id, points: params.points, unallocatedShortfall };
}
