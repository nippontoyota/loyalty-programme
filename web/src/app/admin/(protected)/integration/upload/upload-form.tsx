'use client';

import { useActionState } from 'react';
import { uploadAndSyncAction, type UploadSyncState } from './actions';

const initialState: UploadSyncState = { status: 'idle' };

export interface LockedBranch {
  dealerCode: string;
  branchCode: string;
  branchName: string;
}

export function UploadForm({ locked }: { locked?: LockedBranch | null }) {
  const [state, formAction, pending] = useActionState(uploadAndSyncAction, initialState);

  return (
    <form action={formAction} className="space-y-4">
      {locked ? (
        // Read-only display for BRANCH_OPERATOR — the actual values are
        // still submitted via hidden inputs, but the server derives its
        // own copy from the admin's home_dealer_id and ignores these;
        // see actions.ts. This is just so staff can see which branch
        // they're uploading for, not a way to change it.
        <div className="flex gap-3">
          <input type="hidden" name="dealerCode" value={locked.dealerCode} />
          <input type="hidden" name="branchCode" value={locked.branchCode} />
          <div className="flex-1">
            <label className="mb-1 block text-sm font-medium text-brand-navy">Dealer code</label>
            <p className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground/70">{locked.dealerCode}</p>
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-sm font-medium text-brand-navy">Branch code</label>
            <p className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground/70">
              {locked.branchCode} — {locked.branchName}
            </p>
          </div>
        </div>
      ) : (
        <div className="flex gap-3">
          <div className="flex-1">
            <label className="mb-1 block text-sm font-medium text-brand-navy">Dealer code</label>
            <input name="dealerCode" required placeholder="e.g. GR034" className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-sm font-medium text-brand-navy">Branch code</label>
            <input name="branchCode" required placeholder="e.g. CO01B" className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
          </div>
        </div>
      )}

      <div>
        <label className="mb-1 block text-sm font-medium text-brand-navy">Export files</label>
        <input
          name="files"
          type="file"
          multiple
          required
          accept=".csv,.xlsx,.xls"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-navy file:px-3 file:py-1.5 file:text-white"
        />
        <p className="mt-1 text-xs text-foreground/50">
          Upload that day's TopServ exports for this branch (Financial Report, Cost and Sale, Ser Info, AMC — any mix).
          Only Financial Report records generate points; the rest are parsed but not wired to the ledger yet.
        </p>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Processing…' : 'Upload & sync'}
      </button>

      {state.status === 'error' && (
        <p role="alert" className="text-sm text-[color:var(--danger)]">
          {state.message}
        </p>
      )}

      {state.status === 'success' && state.summary && (
        <div role="status" className="rounded-xl border border-border bg-background p-4 text-sm">
          <p className="mb-2 font-medium text-[color:var(--success)]">{state.message}</p>
          <ul className="space-y-1 text-foreground/70">
            <li>Files processed: {state.summary.filesProcessed}</li>
            <li>Financial Report records seen: {state.summary.recordsSeen}</li>
            <li>Transactions created: {state.summary.transactionsCreated}</li>
            <li>Duplicates skipped: {state.summary.transactionsDuplicate}</li>
            <li>Unmatched (sent to review queue): {state.summary.transactionsUnmatched}</li>
            <li>Failed: {state.summary.transactionsFailed}</li>
            <li>Points awarded: {state.summary.pointsAwarded}</li>
          </ul>
          {state.summary.fileErrors.length > 0 && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="mb-1 text-xs font-medium text-[color:var(--danger)]">File errors:</p>
              <ul className="space-y-0.5 text-xs text-[color:var(--danger)]">
                {state.summary.fileErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
