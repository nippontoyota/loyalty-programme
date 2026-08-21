// Scheduled expiry job: finds active lots past their expires_at and
// writes an offsetting points_ledger 'expiry' entry for each, per
// customer. Meant to run daily (brief section 12's "reminder
// notifications" and the expiry itself are separate concerns — this
// module only does the expiry; notification hooks come later, see
// NotificationService, not yet built).

import type { SupabaseClient } from '@supabase/supabase-js';

export interface ExpiryRunSummary {
  lotsExpired: number;
  pointsExpired: number;
  errors: string[];
}

interface ExpiredLotRow {
  id: string;
  customer_id: string;
  remaining_points: number;
  issued_at: string;
  expires_at: string;
}

export async function processExpiredLots(db: SupabaseClient, asOf: Date = new Date()): Promise<ExpiryRunSummary> {
  const { data: expiredLots, error } = await db
    .from('points_lots')
    .select('id, customer_id, remaining_points, issued_at, expires_at')
    .eq('status', 'active')
    .gt('remaining_points', 0)
    .lte('expires_at', asOf.toISOString());
  if (error) throw new Error(`Failed to fetch expired lots: ${error.message}`);

  const summary: ExpiryRunSummary = { lotsExpired: 0, pointsExpired: 0, errors: [] };

  for (const lot of expiredLots as ExpiredLotRow[]) {
    try {
      // expire_points_lot (migration 0012) atomically re-reads and zeroes
      // the lot under a row lock, returning whatever was ACTUALLY
      // remaining at that moment — not the value from the SELECT above,
      // which could be stale if a concurrent admin adjustment already
      // consumed some or all of this lot between that read and here.
      // Using the stale value would over-debit the ledger relative to
      // what the lot really held.
      const { data: expiredPoints, error: expireError } = await db.rpc('expire_points_lot', { p_lot_id: lot.id });
      if (expireError) throw new Error(expireError.message);
      if (expiredPoints === null) {
        // Already fully consumed/expired/reversed by something else since
        // the query above — nothing left to expire, not an error.
        continue;
      }

      const { error: ledgerError } = await db.from('points_ledger').insert({
        customer_id: lot.customer_id,
        transaction_id: null,
        movement_type: 'expiry',
        points: -expiredPoints,
        rule_id: null,
        rule_version: null,
        description: `${expiredPoints} point(s) expired — issued ${lot.issued_at}, expired ${lot.expires_at}.`,
      });
      if (ledgerError) throw new Error(ledgerError.message);

      summary.lotsExpired++;
      summary.pointsExpired += expiredPoints;
    } catch (err) {
      summary.errors.push(`Lot ${lot.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  return summary;
}
