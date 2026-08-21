// Orchestrates: normalized TopServ Financial Report records (already
// produced by ingest.ts) -> resolved customer/vehicle -> idempotent
// `transactions` row -> loyalty calculation -> `points_ledger` entry.
// One integration_logs row per run, for the admin integration-status
// view (brief section 22/31).
//
// Idempotency: relies on the unique (source_system, external_reference)
// index from migration 0001. A duplicate invoice is detected by a
// pre-insert existence check and counted, never re-calculated — the
// same invoice sent twice must never award points twice (brief
// section 18).

import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConfigStore } from '../config';
import { calculateAndPersistEarning } from '../loyalty/persist';
import type { Transaction } from '../loyalty/types';
import type { WithSourceFile } from './ingest';
import { resolveCustomerForRecord } from './resolve-customer';
import { recordToTransactionInput } from './to-transaction';
import type { NormalizedTopServRecord } from './types';

export interface SyncOptions {
  db: SupabaseClient;
  config: ConfigStore;
  dealerCode: string;
  branchCode: string;
  financialReportRecords: WithSourceFile<NormalizedTopServRecord>[];
}

export interface SyncSummary {
  integrationLogId: string;
  recordsSeen: number;
  transactionsCreated: number;
  transactionsDuplicate: number;
  transactionsUnmatched: number;
  transactionsFailed: number;
  pointsAwarded: number;
}

export async function syncFinancialReportRecords(options: SyncOptions): Promise<SyncSummary> {
  const { db, config, dealerCode, branchCode, financialReportRecords } = options;

  const { data: logRow, error: logError } = await db
    .from('integration_logs')
    .insert({ source_system: 'topserv', dealer_code: dealerCode, branch_code: branchCode, status: 'running' })
    .select('id')
    .single();
  if (logError) throw new Error(`Failed to create integration_logs row: ${logError.message}`);
  const integrationLogId = logRow.id;

  const { data: dealer, error: dealerError } = await db
    .from('dealers')
    .select('id')
    .eq('branch_code', branchCode)
    .maybeSingle();
  if (dealerError) throw new Error(`Dealer lookup failed: ${dealerError.message}`);

  const errors: string[] = [];
  let created = 0;
  let duplicate = 0;
  let unmatched = 0;
  let failed = 0;
  let pointsAwarded = 0;

  if (!dealer) {
    errors.push(`No dealer on file with branch_code '${branchCode}' — refusing to guess; sync aborted.`);
    await db
      .from('integration_logs')
      .update({
        run_completed_at: new Date().toISOString(),
        records_seen: financialReportRecords.length,
        transactions_failed: financialReportRecords.length,
        errors,
        status: 'failed',
      })
      .eq('id', integrationLogId);
    return {
      integrationLogId,
      recordsSeen: financialReportRecords.length,
      transactionsCreated: 0,
      transactionsDuplicate: 0,
      transactionsUnmatched: 0,
      transactionsFailed: financialReportRecords.length,
      pointsAwarded: 0,
    };
  }

  for (const record of financialReportRecords) {
    try {
      const built = recordToTransactionInput(record, '', null, dealer.id, config);
      if (built.kind === 'skip') {
        failed++;
        errors.push(`${record.sourceFile} / invoice ${record.invoiceKey.raw ?? '(none)'}: ${built.reason}`);
        continue;
      }

      const externalReference = built.input.external_reference;
      const { data: existing, error: existingError } = await db
        .from('transactions')
        .select('*')
        .eq('source_system', 'topserv')
        .eq('external_reference', externalReference)
        .maybeSingle();
      if (existingError) throw new Error(existingError.message);
      if (existing) {
        if (existing.points_processed_at) {
          duplicate++;
          continue;
        }
        // Row exists but never finished the earning pipeline (migration
        // 0012) — a previous run crashed between inserting this
        // transaction and completing calculateAndPersistEarning. Retry
        // rather than silently counting it as an already-handled
        // duplicate, which would leave it permanently stuck.
        const retryTxn: Transaction = {
          id: existing.id,
          customerId: existing.customer_id,
          vehicleId: existing.vehicle_id,
          dealerId: existing.dealer_id,
          department: existing.department,
          transactionType: existing.transaction_type,
          category: existing.category,
          amount: existing.amount,
          status: existing.status,
          occurredAt: existing.occurred_at,
        };
        const retryEarning = await calculateAndPersistEarning(db, retryTxn, config);
        if (retryEarning.kind === 'earned') {
          pointsAwarded += retryEarning.points;
        } else if (retryEarning.kind === 'rule_conflict') {
          errors.push(`Invoice ${record.invoiceKey.raw}: retried a previously-stuck transaction, rule conflict — ${retryEarning.message}`);
        }
        // 'not_eligible' on retry is an expected, explained outcome —
        // not an error, same as the first-attempt path below.
        duplicate++;
        continue;
      }

      const resolution = await resolveCustomerForRecord(db, record);
      if (resolution.kind === 'unmatched') {
        unmatched++;
        const { error: unmatchedError } = await db.from('topserv_unmatched_transactions').insert({
          dealer_code: dealerCode,
          branch_code: branchCode,
          invoice_key: record.invoiceKey.normalized,
          source_file: record.sourceFile,
          topserv_customer_code: record.customerId,
          topserv_customer_name: record.customerName,
          vehicle_vin: record.vehicleVin,
          vehicle_reg_no: record.vehicleRegNo,
          eligible_amount: built.input.amount,
          occurred_at: built.input.occurred_at,
          reason: resolution.reason,
          raw: record.raw,
        });
        // A conflicting pending row for the same invoice is expected on
        // re-runs before admin resolution — not a failure.
        if (unmatchedError && !unmatchedError.message.includes('duplicate key')) {
          throw new Error(unmatchedError.message);
        }
        continue;
      }

      const finalInput = recordToTransactionInput(record, resolution.customerId, resolution.vehicleId, dealer.id, config);
      if (finalInput.kind === 'skip') {
        failed++;
        errors.push(`${record.sourceFile} / invoice ${record.invoiceKey.raw}: ${finalInput.reason}`);
        continue;
      }

      const { data: txnRow, error: insertError } = await db
        .from('transactions')
        .insert(finalInput.input)
        .select('*')
        .single();
      if (insertError) {
        if (insertError.message.includes('duplicate key')) {
          duplicate++;
          continue;
        }
        throw new Error(insertError.message);
      }
      created++;

      const txn: Transaction = {
        id: txnRow.id,
        customerId: txnRow.customer_id,
        vehicleId: txnRow.vehicle_id,
        dealerId: txnRow.dealer_id,
        department: txnRow.department,
        transactionType: txnRow.transaction_type,
        category: txnRow.category,
        amount: txnRow.amount,
        status: txnRow.status,
        occurredAt: txnRow.occurred_at,
      };

      const earning = await calculateAndPersistEarning(db, txn, config);
      if (earning.kind === 'earned') {
        pointsAwarded += earning.points;
      } else if (earning.kind === 'rule_conflict') {
        errors.push(`Invoice ${record.invoiceKey.raw}: rule conflict — ${earning.message}`);
      }
      // 'not_eligible' is an expected, explained outcome (e.g. sub-
      // minimum amount) — not an error.
    } catch (err) {
      failed++;
      errors.push(
        `${record.sourceFile} / invoice ${record.invoiceKey.raw ?? '(none)'}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }
  }

  await db
    .from('integration_logs')
    .update({
      run_completed_at: new Date().toISOString(),
      records_seen: financialReportRecords.length,
      transactions_created: created,
      transactions_duplicate: duplicate,
      transactions_unmatched: unmatched,
      transactions_failed: failed,
      errors,
      status: 'completed',
    })
    .eq('id', integrationLogId);

  return {
    integrationLogId,
    recordsSeen: financialReportRecords.length,
    transactionsCreated: created,
    transactionsDuplicate: duplicate,
    transactionsUnmatched: unmatched,
    transactionsFailed: failed,
    pointsAwarded,
  };
}
