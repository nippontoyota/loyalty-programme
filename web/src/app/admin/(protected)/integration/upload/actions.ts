'use server';

// Lets an admin run a TopServ sync from the browser by uploading the
// day's export files directly, instead of needing CLI/server access to
// scripts/sync-topserv-day.ts. Confirmed with the business (migration
// 0015) as the PERMANENT integration mechanism, not an interim one —
// Toyota's TopServ access is too restricted for an API/webhook/DB-pull,
// so each branch's own staff uploads their daily exports by hand,
// every day, indefinitely.
//
// Reuses the exact same ingest + sync pipeline the CLI uses.

import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { loadConfigStore } from '../../../../../../../src/lib/config';
import { getServiceRoleClient } from '../../../../../../../src/lib/db';
import { ingestTopServDirectory, syncFinancialReportRecords } from '../../../../../../../src/lib/topserv';
import { requireAdminRole } from '../../../../../lib/data/current-admin';

export interface UploadSyncState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  summary?: {
    filesProcessed: number;
    fileErrors: string[];
    recordsSeen: number;
    transactionsCreated: number;
    transactionsDuplicate: number;
    transactionsUnmatched: number;
    transactionsFailed: number;
    pointsAwarded: number;
  };
}

const SUPPORTED_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls']);

export async function uploadAndSyncAction(_prev: UploadSyncState, formData: FormData): Promise<UploadSyncState> {
  const admin = await requireAdminRole(['SUPER_ADMIN', 'LOYALTY_ADMIN', 'BRANCH_OPERATOR']);

  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);
  let dealerCode: string;
  let branchCode: string;

  if (admin.role === 'BRANCH_OPERATOR') {
    // Never trust client-supplied dealer/branch codes for a role that's
    // supposed to be locked to exactly one branch — the upload form
    // renders these as read-only for BRANCH_OPERATOR, but a locked UI
    // field is not access control; a POST can carry anything. Derive
    // both server-side from the admin's own assigned branch instead.
    if (!admin.homeDealerId) {
      return { status: 'error', message: "Your account isn't linked to a branch — ask an admin to set it before you can upload." };
    }
    const { data: dealer, error: dealerError } = await db
      .from('dealers')
      .select('branch_code, status')
      .eq('id', admin.homeDealerId)
      .maybeSingle();
    if (dealerError) return { status: 'error', message: `Failed to load your branch: ${dealerError.message}` };
    if (!dealer) return { status: 'error', message: 'Your assigned branch no longer exists — ask an admin to fix this.' };
    if (dealer.status !== 'active') return { status: 'error', message: 'Your branch is currently inactive — uploads are disabled.' };
    dealerCode = config.getWithDefault<string>('TOPSERV_DEALER_CODE', 'string');
    branchCode = dealer.branch_code;
  } else {
    dealerCode = String(formData.get('dealerCode') ?? '').trim();
    branchCode = String(formData.get('branchCode') ?? '').trim();
    if (!dealerCode || !branchCode) {
      return { status: 'error', message: 'Dealer code and branch code are required.' };
    }
  }

  const files = formData.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) {
    return { status: 'error', message: 'Select at least one export file (.csv, .xlsx, .xls).' };
  }

  const rejected = files.filter((f) => !SUPPORTED_EXTENSIONS.has(path.extname(f.name).toLowerCase()));
  if (rejected.length > 0) {
    return { status: 'error', message: `Unsupported file type: ${rejected.map((f) => f.name).join(', ')}` };
  }

  const tempDir = await mkdtemp(path.join(tmpdir(), 'topserv-upload-'));
  try {
    for (const file of files) {
      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(path.join(tempDir, file.name), buffer);
    }

    const ingestResult = ingestTopServDirectory({ inputDir: tempDir, dealerCode, branchCode });
    const fileErrors = ingestResult.files.filter((f) => f.error).map((f) => `${f.fileName}: ${f.error}`);

    const syncSummary = await syncFinancialReportRecords({
      db,
      config,
      dealerCode,
      branchCode,
      financialReportRecords: ingestResult.financialReport,
    });

    return {
      status: 'success',
      message: 'Sync complete.',
      summary: {
        filesProcessed: files.length,
        fileErrors,
        recordsSeen: syncSummary.recordsSeen,
        transactionsCreated: syncSummary.transactionsCreated,
        transactionsDuplicate: syncSummary.transactionsDuplicate,
        transactionsUnmatched: syncSummary.transactionsUnmatched,
        transactionsFailed: syncSummary.transactionsFailed,
        pointsAwarded: syncSummary.pointsAwarded,
      },
    };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Sync failed.' };
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
