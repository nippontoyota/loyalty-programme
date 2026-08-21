// Staff-entered flat bonus points (Loyalty_Redemption_Plan.xlsx,
// confirmed with the business) — referrals, insurance policy renewals,
// repurchase bonuses. None of these have a TopServ or other system data
// source; they're awarded by Sales/Counter, UTRUST, and Insurance staff
// through dedicated admin pages, one event at a time. Deliberately NOT
// tier-multiplied (confirmed: multiplier applies only to service-billing
// earning) and NOT run through the transaction/calculatePoints()
// pipeline — there's no transaction amount to rate-calculate from, just
// a flat award looked up from `loyalty_rules`.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../config';
import { writeAuditLog } from '../audit';
import { createLotForEarning } from './lots';

export const STAFF_AWARD_EVENT_TYPES = [
  'new_car_referral',
  'used_car_referral_trade_in',
  'used_car_referral_retail',
  'ntp_to_tp_renewal',
  'repurchase_trade_in_bonus',
  'repurchase_bonus',
] as const;

export type StaffAwardEventType = (typeof STAFF_AWARD_EVENT_TYPES)[number];

export interface AwardStaffPointsParams {
  customerId: string;
  eventType: StaffAwardEventType;
  reference: string;
  adminActor: string;
}

export type AwardStaffPointsResult =
  | { kind: 'awarded'; ledgerEntryId: string; points: number }
  | { kind: 'duplicate_reference' };

export async function awardStaffPoints(
  db: SupabaseClient,
  config: ConfigStore,
  params: AwardStaffPointsParams
): Promise<AwardStaffPointsResult> {
  if (!params.reference.trim()) {
    throw new Error('A reference is required for every staff-awarded bonus.');
  }

  const { data: rule, error: ruleError } = await db
    .from('loyalty_rules')
    .select('id, version, flat_points, calculation_type, status')
    .eq('event_type', params.eventType)
    .eq('status', 'published')
    .maybeSingle();
  if (ruleError) throw new Error(`Failed to load loyalty rule for '${params.eventType}': ${ruleError.message}`);
  if (!rule) throw new Error(`No published rule found for event type '${params.eventType}'.`);
  if (rule.calculation_type !== 'flat' || rule.flat_points == null) {
    throw new Error(`Rule for '${params.eventType}' is not a flat-points rule — cannot use the staff-award path.`);
  }

  // Idempotency: insert first and catch the unique-violation on
  // (event_type, reference), rather than check-then-insert — closes the
  // same race class documented in src/lib/auth/otp.ts's
  // getOrCreateAccountForMobile.
  const { data: eventRow, error: eventError } = await db
    .from('staff_awarded_events')
    .insert({
      event_type: params.eventType,
      customer_id: params.customerId,
      reference: params.reference,
      awarded_by: params.adminActor,
      points: rule.flat_points,
    })
    .select('id')
    .single();
  if (eventError) {
    if (eventError.message.includes('duplicate key')) return { kind: 'duplicate_reference' };
    throw new Error(`Failed to record staff-awarded event: ${eventError.message}`);
  }

  const { data: entry, error: ledgerError } = await db
    .from('points_ledger')
    .insert({
      customer_id: params.customerId,
      transaction_id: null,
      movement_type: 'earning',
      points: rule.flat_points,
      rule_id: rule.id,
      rule_version: rule.version,
      description: `${params.eventType.replace(/_/g, ' ')} — awarded by ${params.adminActor} (ref: ${params.reference})`,
      metadata: { basePoints: rule.flat_points, tierMultiplier: 1 },
    })
    .select('id')
    .single();
  if (ledgerError) throw new Error(`Failed to write points_ledger entry: ${ledgerError.message}`);

  const { error: linkError } = await db
    .from('staff_awarded_events')
    .update({ ledger_entry_id: entry.id })
    .eq('id', eventRow.id);
  if (linkError) throw new Error(`Failed to link ledger entry to staff_awarded_events: ${linkError.message}`);

  const validityMonths = config.getWithDefault<number>('POINT_VALIDITY_MONTHS', 'number');
  await createLotForEarning(db, {
    ledgerEntryId: entry.id,
    customerId: params.customerId,
    points: rule.flat_points,
    issuedAt: new Date(),
    validityMonths,
  });

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: params.adminActor,
    action: 'points.staff_award',
    entityType: 'points_ledger',
    entityId: entry.id,
    after: { customerId: params.customerId, eventType: params.eventType, points: rule.flat_points, reference: params.reference },
    reason: `${params.eventType} bonus`,
  });

  return { kind: 'awarded', ledgerEntryId: entry.id, points: rule.flat_points };
}
