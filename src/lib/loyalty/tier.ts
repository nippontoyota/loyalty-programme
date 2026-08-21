// Tier engine — qualifying spend, current/next tier, and the real tier
// multiplier that feeds calculate.ts's tierMultiplierOverride (see that
// file's header comment on why this replaces the no-op stage via an
// override rather than a pipeline restructure).
//
// Split into a pure calculator (computeTierSnapshot / computePeriodWindow
// — no I/O, directly unit-testable against the brief's boundary cases)
// and a DB-aware wrapper (getCustomerTierSnapshot) that fetches tiers
// and qualifying transactions.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../config';

export type TierPeriod = 'calendar_year' | 'rolling_12_months' | 'anniversary_year';

export interface LoyaltyTier {
  id: string;
  name: string;
  sortOrder: number;
  annualSpendThreshold: number;
  multiplier: number;
  active: boolean;
}

export interface TierSnapshot {
  currentTier: LoyaltyTier | null;
  nextTier: LoyaltyTier | null;
  qualifyingSpend: number;
  amountRemainingToNextTier: number | null;
  /** 0..1 progress within the current->next band; null if there's no next tier. */
  progressToNextTier: number | null;
  /** currentTier's multiplier, or 1.0 if spend hasn't reached the lowest tier yet. */
  multiplier: number;
}

/** Ascending-threshold tier lookup. Boundary rule: spend == threshold qualifies
 * for that tier (matches the brief's stated boundaries exactly: 15000 -> Silver). */
export function computeTierSnapshot(qualifyingSpend: number, tiers: LoyaltyTier[]): TierSnapshot {
  const active = [...tiers].filter((t) => t.active).sort((a, b) => a.sortOrder - b.sortOrder);

  let currentTier: LoyaltyTier | null = null;
  let currentIndex = -1;
  for (let i = 0; i < active.length; i++) {
    if (qualifyingSpend >= active[i].annualSpendThreshold) {
      currentTier = active[i];
      currentIndex = i;
    } else {
      break;
    }
  }

  const nextTier = active[currentIndex + 1] ?? null;

  let amountRemainingToNextTier: number | null = null;
  let progressToNextTier: number | null = null;
  if (nextTier) {
    const floor = currentTier ? currentTier.annualSpendThreshold : 0;
    const span = nextTier.annualSpendThreshold - floor;
    amountRemainingToNextTier = Math.max(0, nextTier.annualSpendThreshold - qualifyingSpend);
    progressToNextTier = span > 0 ? Math.min(1, Math.max(0, (qualifyingSpend - floor) / span)) : 1;
  }

  return {
    currentTier,
    nextTier,
    qualifyingSpend,
    amountRemainingToNextTier,
    progressToNextTier,
    multiplier: currentTier?.multiplier ?? 1.0,
  };
}

/**
 * The qualifying-spend window for `period`, ending at `now`. Windows are
 * always [start, now] — future transactions obviously can't count yet,
 * so a calendar-year window on 13 Aug is Jan 1 -> 13 Aug, not the full
 * year. `anchorDate` (e.g. customer enrollment date) is required for
 * anniversary_year and ignored otherwise.
 */
export function computePeriodWindow(
  period: TierPeriod,
  now: Date,
  anchorDate?: Date
): { from: Date; to: Date } {
  if (period === 'rolling_12_months') {
    const from = new Date(now);
    from.setUTCMonth(from.getUTCMonth() - 12);
    return { from, to: now };
  }

  if (period === 'anniversary_year') {
    if (!anchorDate) {
      throw new Error('anniversary_year period requires an anchorDate (customer enrollment date).');
    }
    const anniversaryThisYear = new Date(
      Date.UTC(now.getUTCFullYear(), anchorDate.getUTCMonth(), anchorDate.getUTCDate())
    );
    const from = anniversaryThisYear <= now
      ? anniversaryThisYear
      : new Date(Date.UTC(now.getUTCFullYear() - 1, anchorDate.getUTCMonth(), anchorDate.getUTCDate()));
    return { from, to: now };
  }

  // calendar_year
  return { from: new Date(Date.UTC(now.getUTCFullYear(), 0, 1)), to: now };
}

interface LoyaltyTierRow {
  id: string;
  name: string;
  sort_order: number;
  annual_spend_threshold: number;
  multiplier: number;
  active: boolean;
}

export async function fetchActiveTiers(db: SupabaseClient): Promise<LoyaltyTier[]> {
  const { data, error } = await db.from('loyalty_tiers').select('*').eq('active', true);
  if (error) throw new Error(`Failed to fetch loyalty_tiers: ${error.message}`);
  return (data as LoyaltyTierRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    sortOrder: r.sort_order,
    annualSpendThreshold: r.annual_spend_threshold,
    multiplier: r.multiplier,
    active: r.active,
  }));
}

export async function getCustomerTierSnapshot(
  db: SupabaseClient,
  customerId: string,
  config: ConfigStore
): Promise<TierSnapshot> {
  const period = config.getWithDefault<TierPeriod>('LOYALTY_TIER_PERIOD', 'string');

  const { data: customer, error: customerError } = await db
    .from('customers')
    .select('created_at')
    .eq('id', customerId)
    .single();
  if (customerError) throw new Error(`Failed to fetch customer for tier calculation: ${customerError.message}`);

  const now = new Date();
  const anchorDate = new Date(customer.created_at);
  const { from, to } = computePeriodWindow(period, now, anchorDate);

  const { data: txns, error: txnError } = await db
    .from('transactions')
    .select('amount')
    .eq('customer_id', customerId)
    .eq('status', 'posted')
    .gte('occurred_at', from.toISOString())
    .lte('occurred_at', to.toISOString());
  if (txnError) throw new Error(`Failed to fetch qualifying transactions: ${txnError.message}`);

  const qualifyingSpend = (txns as { amount: number }[]).reduce((sum, t) => sum + t.amount, 0);
  const tiers = await fetchActiveTiers(db);

  return computeTierSnapshot(qualifyingSpend, tiers);
}
