'use server';

import { revalidatePath } from 'next/cache';
import { loadConfigStore } from '../../../../../../src/lib/config';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { calculateAndPersistEarning } from '../../../../../../src/lib/loyalty';
import type { Transaction } from '../../../../../../src/lib/loyalty';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export interface ResolveState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

/**
 * Admin resolution for a TopServ invoice that couldn't be auto-matched
 * to a customer (src/lib/topserv/resolve-customer.ts). Completes the
 * same pipeline sync.ts would have run automatically had matching
 * succeeded: creates the transaction, then runs the earning
 * calculation — this is a real fix, not just clearing the flag.
 */
export async function resolveUnmatchedAction(_prev: ResolveState, formData: FormData): Promise<ResolveState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);

  const id = String(formData.get('id') ?? '');
  const customerId = String(formData.get('customerId') ?? '').trim();
  if (!id || !customerId) return { status: 'error', message: 'A customer ID is required to resolve.' };

  const db = getServiceRoleClient();

  const { data: row, error: rowError } = await db
    .from('topserv_unmatched_transactions')
    .select('*')
    .eq('id', id)
    .single();
  if (rowError) return { status: 'error', message: rowError.message };
  if (row.status !== 'pending') return { status: 'error', message: 'This record was already resolved.' };

  const { data: customer, error: customerError } = await db
    .from('customers')
    .select('id')
    .eq('id', customerId)
    .maybeSingle();
  if (customerError) return { status: 'error', message: customerError.message };
  if (!customer) return { status: 'error', message: `No customer found with id ${customerId}.` };

  const { data: dealer, error: dealerError } = await db
    .from('dealers')
    .select('id')
    .eq('branch_code', row.branch_code)
    .maybeSingle();
  if (dealerError) return { status: 'error', message: dealerError.message };
  if (!dealer) return { status: 'error', message: `No dealer on file for branch_code '${row.branch_code}'.` };

  let vehicleId: string | null = null;
  if (row.vehicle_reg_no) {
    const { data: vehicle } = await db.from('vehicles').select('id').eq('registration_number', row.vehicle_reg_no).maybeSingle();
    vehicleId = vehicle?.id ?? null;
  }

  const config = await loadConfigStore(db);
  const department = config.getWithDefault<'counter' | 'utrust' | 'insurance'>('TOPSERV_FINANCIAL_REPORT_DEPARTMENT', 'string');

  const { data: txnRow, error: insertError } = await db
    .from('transactions')
    .insert({
      customer_id: customerId,
      vehicle_id: vehicleId,
      dealer_id: dealer.id,
      department,
      transaction_type: 'service_billing',
      category: null,
      amount: row.eligible_amount,
      tax_amount: null,
      source_system: 'topserv',
      external_reference: row.invoice_key,
      status: 'posted',
      occurred_at: row.occurred_at,
    })
    .select('*')
    .single();

  let resolvedTxnRow = txnRow;
  if (insertError) {
    if (!insertError.message.includes('duplicate key')) {
      return { status: 'error', message: insertError.message };
    }
    // A transaction for this invoice already exists — normally that
    // means "already resolved", but if a previous attempt crashed after
    // this insert and before calculateAndPersistEarning finished below,
    // the row exists with points_processed_at still null. Retry it
    // instead of dead-ending on "already exists" with no way forward.
    const { data: existing, error: existingError } = await db
      .from('transactions')
      .select('*')
      .eq('source_system', 'topserv')
      .eq('external_reference', row.invoice_key)
      .single();
    if (existingError) return { status: 'error', message: existingError.message };
    if (existing.points_processed_at) {
      return { status: 'error', message: 'A transaction for this invoice already exists — resolving would double-count it.' };
    }
    resolvedTxnRow = existing;
  }

  const txn: Transaction = {
    id: resolvedTxnRow.id,
    customerId: resolvedTxnRow.customer_id,
    vehicleId: resolvedTxnRow.vehicle_id,
    dealerId: resolvedTxnRow.dealer_id,
    department: resolvedTxnRow.department,
    transactionType: resolvedTxnRow.transaction_type,
    category: resolvedTxnRow.category,
    amount: resolvedTxnRow.amount,
    status: resolvedTxnRow.status,
    occurredAt: resolvedTxnRow.occurred_at,
  };
  const earning = await calculateAndPersistEarning(db, txn, config);

  const { error: updateError } = await db
    .from('topserv_unmatched_transactions')
    .update({ status: 'resolved', resolved_customer_id: customerId, resolved_by: admin.email, resolved_at: new Date().toISOString() })
    .eq('id', id);
  if (updateError) return { status: 'error', message: updateError.message };

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'topserv.unmatched.resolve',
    entityType: 'topserv_unmatched_transactions',
    entityId: id,
    after: { customerId, transactionId: resolvedTxnRow.id, earning },
  });

  revalidatePath('/admin/integration');
  return {
    status: 'success',
    message: earning.kind === 'earned' ? `Resolved — ${earning.points} points awarded.` : `Resolved — ${earning.kind}.`,
  };
}

export async function ignoreUnmatchedAction(formData: FormData): Promise<void> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN']);
  const id = String(formData.get('id') ?? '');
  if (!id) return;

  const db = getServiceRoleClient();
  const { error } = await db
    .from('topserv_unmatched_transactions')
    .update({ status: 'ignored', resolved_by: admin.email, resolved_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'topserv.unmatched.ignore',
    entityType: 'topserv_unmatched_transactions',
    entityId: id,
  });

  revalidatePath('/admin/integration');
}
