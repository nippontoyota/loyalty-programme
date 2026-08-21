// DB-aware glue around the pure calculate.ts / ledger.ts engine.
// calculate.ts and ledger.ts stay persistence-free by design (see their
// header comments) — this module is the only place that reads
// loyalty_rules and writes points_ledger.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../config';
import { calculatePoints, RuleConflictError } from './calculate';
import { buildLedgerEntry } from './ledger';
import { createLotForEarning } from './lots';
import { getCustomerTierSnapshot } from './tier';
import type { LoyaltyRule, Transaction } from './types';

export type EarningResult =
  | { kind: 'earned'; ledgerEntryId: string; points: number }
  | { kind: 'not_eligible'; reason: string }
  | { kind: 'rule_conflict'; message: string };

interface LoyaltyRuleRow {
  id: string;
  event_type: string;
  department: 'counter' | 'utrust' | 'insurance' | null;
  category: string | null;
  calculation_type: LoyaltyRule['calculationType'];
  base_rate: number | null;
  flat_points: number | null;
  min_amount: number | null;
  max_amount: number | null;
  default_tier_multiplier: number;
  default_campaign_multiplier: number;
  version: number;
  status: LoyaltyRule['status'];
  effective_from: string | null;
  effective_to: string | null;
}

function mapRuleRow(r: LoyaltyRuleRow): LoyaltyRule {
  return {
    id: r.id,
    eventType: r.event_type,
    department: r.department,
    category: r.category,
    calculationType: r.calculation_type,
    baseRate: r.base_rate,
    flatPoints: r.flat_points,
    minAmount: r.min_amount,
    maxAmount: r.max_amount,
    defaultTierMultiplier: r.default_tier_multiplier,
    defaultCampaignMultiplier: r.default_campaign_multiplier,
    version: r.version,
    status: r.status,
    effectiveFrom: r.effective_from,
    effectiveTo: r.effective_to,
  };
}

export async function fetchPublishedRules(db: SupabaseClient, eventType: string): Promise<LoyaltyRule[]> {
  const { data, error } = await db
    .from('loyalty_rules')
    .select('*')
    .eq('event_type', eventType)
    .eq('status', 'published');
  if (error) throw new Error(`Failed to fetch loyalty_rules for '${eventType}': ${error.message}`);
  return (data as LoyaltyRuleRow[]).map(mapRuleRow);
}

/**
 * Runs the earning pipeline for an already-inserted `transactions` row
 * and, if eligible, writes the points_ledger entry. Idempotency is the
 * caller's responsibility (transactions.external_reference uniqueness —
 * see src/lib/topserv/sync.ts) — this function assumes it is being
 * called exactly once per transaction row.
 *
 * Marks transactions.points_processed_at (migration 0012) once
 * runEarningPipeline reaches ANY terminal outcome — earned, ineligible,
 * or a flagged rule conflict are all real, final answers. Only an
 * exception thrown out of the pipeline (a genuine unexpected failure,
 * not a business-logic outcome) leaves it null, which is what sync.ts
 * checks to retry a stuck transaction instead of skipping it as an
 * already-processed duplicate.
 */
export async function calculateAndPersistEarning(
  db: SupabaseClient,
  txn: Transaction,
  config: ConfigStore
): Promise<EarningResult> {
  const result = await runEarningPipeline(db, txn, config);

  const { error: markError } = await db
    .from('transactions')
    .update({ points_processed_at: new Date().toISOString() })
    .eq('id', txn.id);
  if (markError) throw new Error(`Failed to mark transaction ${txn.id} as processed: ${markError.message}`);

  return result;
}

async function runEarningPipeline(db: SupabaseClient, txn: Transaction, config: ConfigStore): Promise<EarningResult> {
  const rules = await fetchPublishedRules(db, txn.transactionType);
  const tierSnapshot = await getCustomerTierSnapshot(db, txn.customerId, config);

  let result;
  try {
    result = calculatePoints(txn, rules, { tierMultiplierOverride: tierSnapshot.multiplier });
  } catch (err) {
    if (err instanceof RuleConflictError) {
      return { kind: 'rule_conflict', message: err.message };
    }
    throw err;
  }

  if (!result.eligible) {
    return { kind: 'not_eligible', reason: result.reason ?? 'Not eligible.' };
  }

  const entry = buildLedgerEntry(txn, result);
  if (!entry) {
    return { kind: 'not_eligible', reason: 'Eligible but resolved to zero points; no ledger entry written.' };
  }

  const { data, error } = await db
    .from('points_ledger')
    .insert({
      customer_id: entry.customerId,
      transaction_id: entry.transactionId,
      movement_type: entry.movementType,
      points: entry.points,
      rule_id: entry.ruleId,
      rule_version: entry.ruleVersion,
      description: entry.description,
      metadata: entry.metadata ?? null,
    })
    .select('id')
    .single();
  if (error) throw new Error(`Failed to write points_ledger entry: ${error.message}`);

  const validityMonths = config.getWithDefault<number>('POINT_VALIDITY_MONTHS', 'number');
  await createLotForEarning(db, {
    ledgerEntryId: data.id,
    customerId: entry.customerId,
    points: entry.points,
    issuedAt: new Date(txn.occurredAt),
    validityMonths,
  });

  return { kind: 'earned', ledgerEntryId: data.id, points: entry.points };
}
