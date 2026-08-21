// Category-capped, staff-mediated redemption (Loyalty_Redemption_Plan.xlsx,
// confirmed with the business). Never customer self-service, never a
// TopServ integration — a staff member looks at the customer's balance
// in person and deducts points. This reuses the exact same lot-allocation
// machinery as adjust.ts's negative adjustments (allocatePoints/
// applyAllocation, atomic via the consume_points_lot RPC — migration
// 0012), just with a category (a `rewards` row, migration 0013 repurposes
// `required_points` as "cap per redemption event" rather than "catalog
// item cost") and a hard cap check. Confirmed: 1 point = ₹1, no minimum
// redemption floor.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../config';
import { writeAuditLog } from '../audit';
import { allocatePoints, applyAllocation, fetchActiveLots } from './lots';

export interface RedeemPointsParams {
  customerId: string;
  rewardId: string;
  points: number;
  reference: string;
  adminActor: string;
}

export interface RedeemPointsResult {
  ledgerEntryId: string;
  points: number;
  categoryName: string;
  /** > 0 only if a genuine race consumed lots between the balance check
   * below and allocation — see lots.ts's applyAllocation comment. */
  unallocatedShortfall: number;
}

export interface RedemptionCategory {
  name: string;
  requiredPoints: number;
  status: string;
}

/**
 * Pure eligibility check, split out from redeemPoints for unit testing
 * without a DB: category must be active, the request must not exceed
 * the category's per-redemption cap, and must not exceed the customer's
 * actual available balance (confirmed: no minimum redemption floor).
 */
export function evaluateRedemption(
  category: RedemptionCategory,
  requestedPoints: number,
  availableBalance: number
): { ok: true } | { ok: false; message: string } {
  if (category.status !== 'active') {
    return { ok: false, message: `'${category.name}' is not currently available for redemption.` };
  }
  if (requestedPoints > category.requiredPoints) {
    return {
      ok: false,
      message: `Cannot redeem ${requestedPoints} points for '${category.name}' — the cap for this category is ${category.requiredPoints} points per redemption.`,
    };
  }
  if (requestedPoints > availableBalance) {
    return { ok: false, message: `Cannot redeem ${requestedPoints} points — customer only has ${availableBalance} available.` };
  }
  return { ok: true };
}

export async function redeemPoints(
  db: SupabaseClient,
  config: ConfigStore,
  params: RedeemPointsParams
): Promise<RedeemPointsResult> {
  if (params.points <= 0) {
    throw new Error('Redemption points must be a positive number.');
  }
  if (!params.reference.trim()) {
    throw new Error('A reference is required for every redemption.');
  }

  const { data: reward, error: rewardError } = await db
    .from('rewards')
    .select('id, name, required_points, status')
    .eq('id', params.rewardId)
    .maybeSingle();
  if (rewardError) throw new Error(`Failed to load redemption category: ${rewardError.message}`);
  if (!reward) throw new Error('Redemption category not found.');

  // Redemption is a real, immediate discount handed to the customer in
  // person — unlike a manual adjustment (admin-override authority), it
  // must never exceed the customer's actual balance, so this is checked
  // up front rather than allowed to silently under-allocate.
  const { data: summary, error: summaryError } = await db
    .from('customer_points_summary')
    .select('available_points')
    .eq('customer_id', params.customerId)
    .maybeSingle();
  if (summaryError) throw new Error(`Failed to check customer balance: ${summaryError.message}`);
  const availableBalance = summary?.available_points ?? 0;

  const eligibility = evaluateRedemption(
    { name: reward.name, requiredPoints: reward.required_points, status: reward.status },
    params.points,
    availableBalance
  );
  if (!eligibility.ok) throw new Error(eligibility.message);

  const { data: entry, error } = await db
    .from('points_ledger')
    .insert({
      customer_id: params.customerId,
      transaction_id: null,
      movement_type: 'redemption',
      points: -params.points,
      rule_id: null,
      rule_version: null,
      description: `Redeemed for ${reward.name} by ${params.adminActor} (ref: ${params.reference})`,
      metadata: { rewardId: reward.id, categoryName: reward.name, cap: reward.required_points },
    })
    .select('id')
    .single();
  if (error) throw new Error(`Failed to write redemption ledger entry: ${error.message}`);

  const method = config.getWithDefault<string>('POINT_ALLOCATION_METHOD', 'string');
  const activeLots = await fetchActiveLots(db, params.customerId);
  const allocation = allocatePoints(activeLots, params.points, method);
  if (allocation.allocations.length > 0) {
    await applyAllocation(db, allocation.allocations);
  }

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: params.adminActor,
    action: 'points.redeem',
    entityType: 'points_ledger',
    entityId: entry.id,
    after: {
      customerId: params.customerId,
      rewardId: reward.id,
      categoryName: reward.name,
      points: params.points,
      reference: params.reference,
    },
    reason: `Redeemed at showroom: ${reward.name}`,
  });

  return {
    ledgerEntryId: entry.id,
    points: params.points,
    categoryName: reward.name,
    unallocatedShortfall: allocation.shortfall,
  };
}
