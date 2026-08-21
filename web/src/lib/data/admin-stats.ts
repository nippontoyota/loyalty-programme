// Aggregate queries for the admin dashboard (brief section 22). Kept
// separate from the customer-facing data layer since these read across
// all customers — this must never be reachable from anything the
// customer portal calls.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../../../../src/lib/config';
import {
  computePeriodWindow,
  computeTierSnapshot,
  fetchActiveTiers,
  getCustomerTierSnapshot,
  type TierPeriod,
} from '../../../../src/lib/loyalty';

const EXPIRING_SOON_WINDOW_DAYS = 30;
const LARGE_ADJUSTMENT_THRESHOLD = 500;
const NEEDS_ATTENTION_WINDOW_HOURS = 24;

export interface AdminDashboardStats {
  totalCustomers: number;
  activeCustomers: number;
  tierDistribution: Record<string, number>;
  pointsIssued: number;
  pointsRedeemed: number;
  pointsExpired: number;
  pointsAdjustedNet: number;
  pointsExpiringSoon: number;
  totalQualifyingSpend: number;
  recentTransactions: {
    id: string;
    customerName: string;
    dealerName: string;
    amount: number;
    occurredAt: string;
  }[];
  lastIntegrationRun: {
    status: string;
    branchCode: string | null;
    runStartedAt: string;
    recordsSeen: number;
    transactionsCreated: number;
    transactionsFailed: number;
  } | null;
  pendingUnmatchedCount: number;
  needsAttention: NeedsAttentionItem[];
}

/**
 * Replaces an N-round-trip-per-customer loop (one full
 * getCustomerTierSnapshot call — 2+ queries each — per active customer)
 * with 2 bulk queries total, then the same pure computeTierSnapshot()
 * logic in memory. Only handles the confirmed rolling_12_months period
 * (BUSINESS_RULES.md) with a full fast path — it's the same window for
 * every customer (today minus 12 months), so spend can be aggregated in
 * one query with no per-customer join-date logic needed. anniversary_year
 * remains genuinely personalized per customer (a different window per
 * signup date) and falls back to the original per-customer loop.
 */
async function getTierDistribution(
  db: SupabaseClient,
  config: ConfigStore,
  customers: { id: string; created_at: string }[]
): Promise<Record<string, number>> {
  const period = config.getWithDefault<TierPeriod>('LOYALTY_TIER_PERIOD', 'string');
  const tierDistribution: Record<string, number> = {};

  if (period !== 'rolling_12_months') {
    for (const c of customers) {
      const snapshot = await getCustomerTierSnapshot(db, c.id, config);
      const label = snapshot.currentTier?.name ?? 'No tier yet';
      tierDistribution[label] = (tierDistribution[label] ?? 0) + 1;
    }
    return tierDistribution;
  }

  const tiers = await fetchActiveTiers(db);
  const { from, to } = computePeriodWindow('rolling_12_months', new Date());

  const { data: txns, error: txnError } = await db
    .from('transactions')
    .select('customer_id, amount')
    .eq('status', 'posted')
    .gte('occurred_at', from.toISOString())
    .lte('occurred_at', to.toISOString());
  if (txnError) throw new Error(`Failed to fetch qualifying transactions: ${txnError.message}`);

  const spendByCustomer = new Map<string, number>();
  for (const t of (txns ?? []) as { customer_id: string; amount: number }[]) {
    spendByCustomer.set(t.customer_id, (spendByCustomer.get(t.customer_id) ?? 0) + t.amount);
  }

  for (const c of customers) {
    const snapshot = computeTierSnapshot(spendByCustomer.get(c.id) ?? 0, tiers);
    const label = snapshot.currentTier?.name ?? 'No tier yet';
    tierDistribution[label] = (tierDistribution[label] ?? 0) + 1;
  }

  return tierDistribution;
}

export interface NeedsAttentionItem {
  kind: 'large_adjustment' | 'negative_balance' | 'repeat_adjustment';
  customerId: string;
  customerName: string;
  detail: string;
  occurredAt: string | null;
}

/**
 * Everything here is directly queryable from data the app already
 * writes (points_ledger, customer_points_summary) — this just surfaces
 * it in one place instead of requiring a staff member to read the audit
 * log line by line to spot it.
 */
async function getNeedsAttention(db: SupabaseClient): Promise<NeedsAttentionItem[]> {
  const since = new Date(Date.now() - NEEDS_ATTENTION_WINDOW_HOURS * 3_600_000).toISOString();

  const [{ data: adjustments, error: adjustmentsError }, { data: negativeBalances, error: negativeError }] = await Promise.all([
    db
      .from('points_ledger')
      .select('id, customer_id, points, created_at, customers(name)')
      .eq('movement_type', 'adjustment')
      .gte('created_at', since)
      .order('created_at', { ascending: false }),
    db.from('customer_points_summary').select('customer_id, available_points').lt('available_points', 0),
  ]);
  if (adjustmentsError) throw new Error(`Failed to load recent adjustments: ${adjustmentsError.message}`);
  if (negativeError) throw new Error(`Failed to load negative balances: ${negativeError.message}`);

  const items: NeedsAttentionItem[] = [];
  const adjustmentRows = (adjustments ?? []) as unknown as {
    id: string;
    customer_id: string;
    points: number;
    created_at: string;
    customers: { name: string } | null;
  }[];

  const byCustomer = new Map<string, typeof adjustmentRows>();
  for (const a of adjustmentRows) {
    if (Math.abs(a.points) > LARGE_ADJUSTMENT_THRESHOLD) {
      items.push({
        kind: 'large_adjustment',
        customerId: a.customer_id,
        customerName: a.customers?.name ?? 'Unknown',
        detail: `${a.points > 0 ? '+' : ''}${a.points} pts manual adjustment`,
        occurredAt: a.created_at,
      });
    }
    const list = byCustomer.get(a.customer_id) ?? [];
    list.push(a);
    byCustomer.set(a.customer_id, list);
  }

  for (const [customerId, list] of byCustomer) {
    if (list.length > 1) {
      items.push({
        kind: 'repeat_adjustment',
        customerId,
        customerName: list[0].customers?.name ?? 'Unknown',
        detail: `${list.length} manual adjustments in the last ${NEEDS_ATTENTION_WINDOW_HOURS}h`,
        occurredAt: list[0].created_at,
      });
    }
  }

  const negativeRows = (negativeBalances ?? []) as { customer_id: string; available_points: number }[];
  if (negativeRows.length > 0) {
    const { data: negCustomers, error: negCustomersError } = await db
      .from('customers')
      .select('id, name')
      .in(
        'id',
        negativeRows.map((r) => r.customer_id)
      );
    if (negCustomersError) throw new Error(`Failed to load customers for negative balances: ${negCustomersError.message}`);
    const nameById = new Map((negCustomers as { id: string; name: string }[]).map((c) => [c.id, c.name]));

    for (const r of negativeRows) {
      items.push({
        kind: 'negative_balance',
        customerId: r.customer_id,
        customerName: nameById.get(r.customer_id) ?? 'Unknown',
        detail: `${r.available_points} available points`,
        occurredAt: null,
      });
    }
  }

  return items;
}

export async function getAdminDashboardStats(db: SupabaseClient, config: ConfigStore): Promise<AdminDashboardStats> {
  const [
    { count: totalCustomers },
    { count: activeCustomers },
    { data: customersForTier },
    { data: earningRows },
    { data: redemptionRows },
    { data: expiryRows },
    { data: adjustmentRows },
    { data: expiringLots },
    { data: spendRows },
    { data: recentTxns },
    { data: lastLog },
    { count: pendingUnmatchedCount },
    needsAttention,
  ] = await Promise.all([
    db.from('customers').select('id', { count: 'exact', head: true }),
    db.from('customers').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    db.from('customers').select('id, created_at').eq('status', 'active'),
    db.from('points_ledger').select('points').eq('movement_type', 'earning'),
    db.from('points_ledger').select('points').eq('movement_type', 'redemption'),
    db.from('points_ledger').select('points').eq('movement_type', 'expiry'),
    db.from('points_ledger').select('points').eq('movement_type', 'adjustment'),
    db
      .from('points_lots')
      .select('remaining_points')
      .eq('status', 'active')
      .lte('expires_at', new Date(Date.now() + EXPIRING_SOON_WINDOW_DAYS * 86_400_000).toISOString()),
    db.from('transactions').select('amount').eq('status', 'posted'),
    db
      .from('transactions')
      .select('id, amount, occurred_at, customers(name), dealers(name)')
      .order('occurred_at', { ascending: false })
      .limit(10),
    db.from('integration_logs').select('*').order('run_started_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('topserv_unmatched_transactions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    getNeedsAttention(db),
  ]);

  const tierDistribution = await getTierDistribution(db, config, (customersForTier ?? []) as { id: string; created_at: string }[]);

  const sum = (rows: { points: number }[] | null) => (rows ?? []).reduce((s, r) => s + Math.abs(r.points), 0);
  const netSum = (rows: { points: number }[] | null) => (rows ?? []).reduce((s, r) => s + r.points, 0);

  return {
    totalCustomers: totalCustomers ?? 0,
    activeCustomers: activeCustomers ?? 0,
    tierDistribution,
    pointsIssued: sum(earningRows),
    pointsRedeemed: sum(redemptionRows),
    pointsExpired: sum(expiryRows),
    pointsAdjustedNet: netSum(adjustmentRows),
    pointsExpiringSoon: (expiringLots ?? []).reduce((s: number, r: { remaining_points: number }) => s + r.remaining_points, 0),
    totalQualifyingSpend: (spendRows ?? []).reduce((s: number, r: { amount: number }) => s + r.amount, 0),
    recentTransactions: (recentTxns ?? []).map((t: any) => ({
      id: t.id,
      customerName: t.customers?.name ?? 'Unknown',
      dealerName: t.dealers?.name ?? 'Unknown',
      amount: t.amount,
      occurredAt: t.occurred_at,
    })),
    lastIntegrationRun: lastLog
      ? {
          status: lastLog.status,
          branchCode: lastLog.branch_code,
          runStartedAt: lastLog.run_started_at,
          recordsSeen: lastLog.records_seen,
          transactionsCreated: lastLog.transactions_created,
          transactionsFailed: lastLog.transactions_failed,
        }
      : null,
    pendingUnmatchedCount: pendingUnmatchedCount ?? 0,
    needsAttention,
  };
}
