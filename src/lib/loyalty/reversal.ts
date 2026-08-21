// Reverses the points earned by a cancelled/refunded transaction.
//
// KNOWN GAP: the TopServ Financial Report shape (the only one wired to
// the ledger — see src/lib/topserv/to-transaction.ts) carries no
// status/cancellation column, so nothing currently calls this
// automatically from the sync pipeline. This module exists so the
// domain logic is correct and ready — brief section 19 requires it —
// but the trigger (a cancellation feed, or an admin action, brief
// section 24) is not yet wired. Do not present automatic reversal
// detection as built until that signal is identified.
//
// Reversal is always for the FULL original earning amount, regardless
// of how much of the lot has since been redeemed/expired — matching
// the brief's example exactly (+250 earned -> cancelled -> -250
// reversal). This can take a customer's available balance negative if
// they already spent/expired those points elsewhere; that is expected,
// not a bug, and must be visible to admins (see the admin points view,
// not yet built).

import type { SupabaseClient } from '@supabase/supabase-js';

export type ReversalOutcome =
  | { kind: 'reversed'; ledgerEntryId: string; points: number }
  | { kind: 'already_reversed' }
  | { kind: 'no_earning_found' };

export async function reverseTransaction(
  db: SupabaseClient,
  transactionId: string,
  newStatus: 'reversed' | 'cancelled' | 'refunded',
  reason: string,
  actor: string
): Promise<ReversalOutcome> {
  const { data: originalEntry, error: originalError } = await db
    .from('points_ledger')
    .select('id, customer_id, points, rule_id, rule_version')
    .eq('transaction_id', transactionId)
    .eq('movement_type', 'earning')
    .maybeSingle();
  if (originalError) throw new Error(`Failed to look up original earning entry: ${originalError.message}`);
  if (!originalEntry) return { kind: 'no_earning_found' };

  const { data: existingReversal, error: reversalCheckError } = await db
    .from('points_ledger')
    .select('id')
    .eq('transaction_id', transactionId)
    .eq('movement_type', 'reversal')
    .maybeSingle();
  if (reversalCheckError) throw new Error(`Failed to check for existing reversal: ${reversalCheckError.message}`);
  if (existingReversal) return { kind: 'already_reversed' };

  const { error: statusError } = await db.from('transactions').update({ status: newStatus }).eq('id', transactionId);
  if (statusError) throw new Error(`Failed to update transaction status: ${statusError.message}`);

  const { data: reversalEntry, error: insertError } = await db
    .from('points_ledger')
    .insert({
      customer_id: originalEntry.customer_id,
      transaction_id: transactionId,
      movement_type: 'reversal',
      points: -originalEntry.points,
      rule_id: originalEntry.rule_id,
      rule_version: originalEntry.rule_version,
      description: `Reversal of ${originalEntry.points} point(s): transaction marked '${newStatus}' by ${actor}. Reason: ${reason}`,
    })
    .select('id')
    .single();
  if (insertError) throw new Error(`Failed to write reversal ledger entry: ${insertError.message}`);

  const { error: lotError } = await db
    .from('points_lots')
    .update({ remaining_points: 0, status: 'reversed', updated_at: new Date().toISOString() })
    .eq('ledger_entry_id', originalEntry.id);
  if (lotError) throw new Error(`Failed to zero out reversed lot: ${lotError.message}`);

  return { kind: 'reversed', ledgerEntryId: reversalEntry.id, points: originalEntry.points };
}
