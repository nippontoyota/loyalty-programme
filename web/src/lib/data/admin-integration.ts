import { getServiceRoleClient } from '../../../../src/lib/db';

export interface IntegrationRun {
  id: string;
  branchCode: string | null;
  dealerCode: string | null;
  status: string;
  runStartedAt: string;
  runCompletedAt: string | null;
  recordsSeen: number;
  transactionsCreated: number;
  transactionsDuplicate: number;
  transactionsUnmatched: number;
  transactionsFailed: number;
  errors: string[];
}

/** branchCode scopes to one branch — used by BRANCH_OPERATOR's read-only
 * view of their own upload history (web/src/app/admin/(protected)/integration/upload/page.tsx);
 * omitted for the full cross-branch view on /admin/integration. */
export async function listIntegrationRuns(limit = 20, branchCode?: string): Promise<IntegrationRun[]> {
  const db = getServiceRoleClient();
  let query = db.from('integration_logs').select('*').order('run_started_at', { ascending: false }).limit(limit);
  if (branchCode) query = query.eq('branch_code', branchCode);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load integration_logs: ${error.message}`);

  return (data as any[]).map((r) => ({
    id: r.id,
    branchCode: r.branch_code,
    dealerCode: r.dealer_code,
    status: r.status,
    runStartedAt: r.run_started_at,
    runCompletedAt: r.run_completed_at,
    recordsSeen: r.records_seen,
    transactionsCreated: r.transactions_created,
    transactionsDuplicate: r.transactions_duplicate,
    transactionsUnmatched: r.transactions_unmatched,
    transactionsFailed: r.transactions_failed,
    errors: r.errors ?? [],
  }));
}

export interface UnmatchedTransaction {
  id: string;
  dealerCode: string;
  branchCode: string;
  invoiceKey: string;
  topservCustomerCode: string | null;
  topservCustomerName: string | null;
  vehicleRegNo: string | null;
  eligibleAmount: number | null;
  occurredAt: string | null;
  reason: string;
  createdAt: string;
}

export async function listPendingUnmatchedTransactions(limit = 50, branchCode?: string): Promise<UnmatchedTransaction[]> {
  const db = getServiceRoleClient();
  let query = db.from('topserv_unmatched_transactions').select('*').eq('status', 'pending').order('created_at', { ascending: false }).limit(limit);
  if (branchCode) query = query.eq('branch_code', branchCode);
  const { data, error } = await query;
  if (error) throw new Error(`Failed to load unmatched transactions: ${error.message}`);

  return (data as any[]).map((r) => ({
    id: r.id,
    dealerCode: r.dealer_code,
    branchCode: r.branch_code,
    invoiceKey: r.invoice_key,
    topservCustomerCode: r.topserv_customer_code,
    topservCustomerName: r.topserv_customer_name,
    vehicleRegNo: r.vehicle_reg_no,
    eligibleAmount: r.eligible_amount,
    occurredAt: r.occurred_at,
    reason: r.reason,
    createdAt: r.created_at,
  }));
}
