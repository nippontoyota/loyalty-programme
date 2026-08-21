// Server-only data access for the customer dashboard. Every function
// takes an already-verified customerId (see current-customer.ts) —
// none of these accept a caller-supplied id from the request.

import { getServiceRoleClient } from '../../../../src/lib/db';
import { loadConfigStore } from '../../../../src/lib/config';
import { getCustomerTierSnapshot, type TierSnapshot } from '../../../../src/lib/loyalty';

export interface PointsSummary {
  availablePoints: number;
  lifetimeEarnedPoints: number;
  redeemedPoints: number;
  expiredPoints: number;
}

/** Confirmed 1 point = ₹1 (system_configuration.REDEMPTION_CONVERSION_RATE,
 * migration 0013) — the rupee equivalent shown next to point totals
 * everywhere a customer sees their balance. */
export async function getRedemptionConversionRate(): Promise<number> {
  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);
  return config.getWithDefault<number>('REDEMPTION_CONVERSION_RATE', 'number');
}

export async function getPointsSummary(customerId: string): Promise<PointsSummary> {
  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('customer_points_summary')
    .select('*')
    .eq('customer_id', customerId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load points summary: ${error.message}`);

  if (!data) {
    return { availablePoints: 0, lifetimeEarnedPoints: 0, redeemedPoints: 0, expiredPoints: 0 };
  }
  return {
    availablePoints: data.available_points,
    lifetimeEarnedPoints: data.lifetime_earned_points,
    redeemedPoints: data.redeemed_points,
    expiredPoints: data.expired_points,
  };
}

export async function getTierProgress(customerId: string): Promise<TierSnapshot> {
  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);
  return getCustomerTierSnapshot(db, customerId, config);
}

export interface ExpiringLot {
  id: string;
  remainingPoints: number;
  expiresAt: string;
}

export async function getExpiringSoonLots(customerId: string, withinDays = 60): Promise<ExpiringLot[]> {
  const db = getServiceRoleClient();
  const cutoff = new Date(Date.now() + withinDays * 86_400_000).toISOString();

  const { data, error } = await db
    .from('points_lots')
    .select('id, remaining_points, expires_at')
    .eq('customer_id', customerId)
    .eq('status', 'active')
    .gt('remaining_points', 0)
    .lte('expires_at', cutoff)
    .order('expires_at', { ascending: true });
  if (error) throw new Error(`Failed to load expiring points: ${error.message}`);

  return (data as { id: string; remaining_points: number; expires_at: string }[]).map((r) => ({
    id: r.id,
    remainingPoints: r.remaining_points,
    expiresAt: r.expires_at,
  }));
}

export interface TierWithBenefits {
  id: string;
  name: string;
  sortOrder: number;
  annualSpendThreshold: number;
  multiplier: number;
  benefits: string[];
}

export async function getAllTiersWithBenefits(): Promise<TierWithBenefits[]> {
  const db = getServiceRoleClient();

  const { data: tiers, error: tiersError } = await db
    .from('loyalty_tiers')
    .select('id, name, sort_order, annual_spend_threshold, multiplier')
    .eq('active', true)
    .order('sort_order', { ascending: true });
  if (tiersError) throw new Error(`Failed to load tiers: ${tiersError.message}`);

  const { data: benefits, error: benefitsError } = await db
    .from('loyalty_tier_benefits')
    .select('tier_id, benefit, sort_order')
    .order('sort_order', { ascending: true });
  if (benefitsError) throw new Error(`Failed to load tier benefits: ${benefitsError.message}`);

  return (tiers as any[]).map((t) => ({
    id: t.id,
    name: t.name,
    sortOrder: t.sort_order,
    annualSpendThreshold: t.annual_spend_threshold,
    multiplier: t.multiplier,
    benefits: (benefits as any[]).filter((b) => b.tier_id === t.id).map((b) => b.benefit),
  }));
}

export interface LedgerHistoryEntry {
  id: string;
  createdAt: string;
  movementType: string;
  points: number;
  description: string;
  basePoints: number | null;
  tierMultiplier: number | null;
  expiresAt: string | null;
  invoiceReference: string | null;
  showroomName: string | null;
  transactionAmount: number | null;
  /** Set on redemption rows (src/lib/loyalty/redemption.ts stores this in
   * metadata) — the category a customer redeemed against, e.g. "Tyre". */
  categoryName: string | null;
}

export async function getPointsHistory(customerId: string, limit = 100): Promise<LedgerHistoryEntry[]> {
  const db = getServiceRoleClient();

  const { data: ledgerRows, error } = await db
    .from('points_ledger')
    .select('id, created_at, movement_type, points, description, metadata, transaction_id')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to load points history: ${error.message}`);

  const transactionIds = [...new Set((ledgerRows as any[]).map((r) => r.transaction_id).filter(Boolean))];
  const lotByLedgerId = new Map<string, { expires_at: string }>();

  let transactionsById = new Map<string, any>();
  if (transactionIds.length > 0) {
    const { data: transactions, error: txnError } = await db
      .from('transactions')
      .select('id, external_reference, amount, dealer_id, dealers(name)')
      .in('id', transactionIds);
    if (txnError) throw new Error(`Failed to load transactions for history: ${txnError.message}`);
    transactionsById = new Map((transactions as any[]).map((t) => [t.id, t]));
  }

  const { data: lots, error: lotsError } = await db
    .from('points_lots')
    .select('ledger_entry_id, expires_at')
    .eq('customer_id', customerId);
  if (lotsError) throw new Error(`Failed to load lots for history: ${lotsError.message}`);
  for (const lot of lots as any[]) lotByLedgerId.set(lot.ledger_entry_id, lot);

  return (ledgerRows as any[]).map((row) => {
    const txn = row.transaction_id ? transactionsById.get(row.transaction_id) : null;
    const lot = lotByLedgerId.get(row.id);
    return {
      id: row.id,
      createdAt: row.created_at,
      movementType: row.movement_type,
      points: row.points,
      description: row.description,
      basePoints: row.metadata?.basePoints ?? null,
      tierMultiplier: row.metadata?.tierMultiplier ?? null,
      expiresAt: lot?.expires_at ?? null,
      invoiceReference: txn?.external_reference ?? null,
      showroomName: txn?.dealers?.name ?? null,
      transactionAmount: txn?.amount ?? null,
      categoryName: row.metadata?.categoryName ?? null,
    };
  });
}
