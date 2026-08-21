import Link from 'next/link';
import { loadConfigStore } from '../../../../../../../src/lib/config';
import { getServiceRoleClient } from '../../../../../../../src/lib/db';
import { getCurrentAdminContext } from '../../../../../lib/data/current-admin';
import { listIntegrationRuns, listPendingUnmatchedTransactions } from '../../../../../lib/data/admin-integration';
import { UploadForm } from './upload-form';

const HISTORY_LIMIT = 10;

export default async function AdminTopServUploadPage() {
  const admin = await getCurrentAdminContext();

  let locked: { dealerCode: string; branchCode: string; branchName: string } | null = null;
  let lockError: string | null = null;
  let ownRuns: Awaited<ReturnType<typeof listIntegrationRuns>> = [];
  let ownUnmatched: Awaited<ReturnType<typeof listPendingUnmatchedTransactions>> = [];

  if (admin?.role === 'BRANCH_OPERATOR') {
    if (!admin.homeDealerId) {
      lockError = "Your account isn't linked to a branch — ask an admin to set it before you can upload.";
    } else {
      const db = getServiceRoleClient();
      const [{ data: dealer, error }, config] = await Promise.all([
        db.from('dealers').select('name, branch_code, status').eq('id', admin.homeDealerId).maybeSingle(),
        loadConfigStore(db),
      ]);
      if (error) {
        lockError = `Failed to load your branch: ${error.message}`;
      } else if (!dealer) {
        lockError = 'Your assigned branch no longer exists — ask an admin to fix this.';
      } else if (dealer.status !== 'active') {
        lockError = 'Your branch is currently inactive — uploads are disabled.';
      } else {
        locked = {
          dealerCode: config.getWithDefault<string>('TOPSERV_DEALER_CODE', 'string'),
          branchCode: dealer.branch_code,
          branchName: dealer.name,
        };
        [ownRuns, ownUnmatched] = await Promise.all([
          listIntegrationRuns(HISTORY_LIMIT, dealer.branch_code),
          listPendingUnmatchedTransactions(HISTORY_LIMIT, dealer.branch_code),
        ]);
      }
    }
  }

  return (
    <div className="space-y-6">
      <div>
        {admin?.role !== 'BRANCH_OPERATOR' && (
          <Link href="/admin/integration" className="text-xs text-brand-accent-text hover:underline">
            ← Integration
          </Link>
        )}
        <h1 className="mt-2 text-2xl font-semibold text-brand-navy">
          {locked ? `Upload TopServ export — ${locked.branchName}` : 'Upload TopServ export'}
        </h1>
        <p className="mt-1 text-sm text-foreground/60">
          {locked
            ? "Upload today's export files for your branch. This is a permanent part of the daily routine — TopServ access is too restricted for an automated feed, so each branch uploads its own files by hand every day."
            : 'Run a sync for one branch by uploading its daily export files directly.'}
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        {lockError ? <p className="text-sm text-[color:var(--danger)]">{lockError}</p> : <UploadForm locked={locked} />}
      </div>

      {locked && (
        <>
          <div className="rounded-2xl border border-border bg-surface shadow-sm">
            <h2 className="border-b border-border p-5 text-sm font-semibold text-brand-navy">Your recent uploads</h2>
            {ownRuns.length === 0 ? (
              <p className="p-5 text-sm text-foreground/50">No uploads yet for your branch.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                      <th className="px-5 py-3">When</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Seen</th>
                      <th className="px-5 py-3 text-right">Created</th>
                      <th className="px-5 py-3 text-right">Unmatched</th>
                      <th className="px-5 py-3 text-right">Failed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ownRuns.map((r) => (
                      <tr key={r.id} className="border-b border-border last:border-0">
                        <td className="px-5 py-3 text-foreground/60">{new Date(r.runStartedAt).toLocaleString()}</td>
                        <td className="px-5 py-3 text-foreground/70">{r.status}</td>
                        <td className="px-5 py-3 text-right">{r.recordsSeen}</td>
                        <td className="px-5 py-3 text-right text-[color:var(--success)]">{r.transactionsCreated}</td>
                        <td className="px-5 py-3 text-right text-[color:var(--warning)]">{r.transactionsUnmatched}</td>
                        <td className="px-5 py-3 text-right text-[color:var(--danger)]">{r.transactionsFailed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {ownUnmatched.length > 0 && (
            <div className="rounded-2xl border border-[color:var(--warning)]/30 bg-surface p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-[color:var(--warning)]">
                Needs a central admin to resolve ({ownUnmatched.length})
              </h2>
              <p className="mb-3 text-xs text-foreground/60">
                These invoices from your branch couldn&apos;t be matched to a customer automatically — a
                SUPER_ADMIN or LOYALTY_ADMIN needs to link them manually at <code>/admin/integration</code>.
              </p>
              <ul className="space-y-1 text-sm text-foreground/70">
                {ownUnmatched.map((u) => (
                  <li key={u.id}>
                    Invoice {u.invoiceKey} — {u.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
