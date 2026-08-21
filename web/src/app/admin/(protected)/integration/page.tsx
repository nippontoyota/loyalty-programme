import Link from 'next/link';
import { listIntegrationRuns, listPendingUnmatchedTransactions } from '../../../../lib/data/admin-integration';
import { StatusBadge } from '../../../../components/status-badge';
import { ResolveForm } from './resolve-form';
import { ignoreUnmatchedAction } from './actions';

export default async function AdminIntegrationPage() {
  const [runs, unmatched] = await Promise.all([listIntegrationRuns(), listPendingUnmatchedTransactions()]);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-brand-navy">Integration</h1>
          <p className="mt-1 text-sm text-foreground/60">TopServ sync history and invoices that need manual customer linking.</p>
        </div>
        <Link
          href="/admin/integration/upload"
          className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light"
        >
          Upload TopServ export
        </Link>
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        <h2 className="border-b border-border p-5 text-sm font-semibold text-brand-navy">
          Unmatched invoices {unmatched.length > 0 && `(${unmatched.length})`}
        </h2>
        {unmatched.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">Nothing pending review.</p>
        ) : (
          <ul className="divide-y divide-border">
            {unmatched.map((u) => (
              <li key={u.id} className="p-5">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-sm font-medium text-brand-navy">
                    Invoice {u.invoiceKey} · {u.branchCode}
                  </span>
                  <span className="text-xs text-foreground/50">{u.eligibleAmount != null ? `₹${u.eligibleAmount.toLocaleString()}` : ''}</span>
                </div>
                <p className="mb-1 text-xs text-foreground/60">
                  TopServ customer: {u.topservCustomerName ?? '—'} ({u.topservCustomerCode ?? '—'})
                  {u.vehicleRegNo ? ` · Vehicle: ${u.vehicleRegNo}` : ''}
                </p>
                <p className="mb-3 text-xs text-[color:var(--warning)]">{u.reason}</p>
                <div className="flex items-center gap-3">
                  <ResolveForm id={u.id} />
                  <form action={ignoreUnmatchedAction}>
                    <input type="hidden" name="id" value={u.id} />
                    <button type="submit" className="text-xs text-foreground/50 hover:underline">
                      Ignore
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        <h2 className="border-b border-border p-5 text-sm font-semibold text-brand-navy">Recent sync runs</h2>
        {runs.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No sync runs yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Started</th>
                  <th className="px-5 py-3">Branch</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Seen</th>
                  <th className="px-5 py-3 text-right">Created</th>
                  <th className="px-5 py-3 text-right">Duplicate</th>
                  <th className="px-5 py-3 text-right">Unmatched</th>
                  <th className="px-5 py-3 text-right">Failed</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3 text-foreground/60">{new Date(r.runStartedAt).toLocaleString()}</td>
                    <td className="px-5 py-3 text-foreground/70">{r.branchCode ?? '—'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-5 py-3 text-right">{r.recordsSeen}</td>
                    <td className="px-5 py-3 text-right text-[color:var(--success)]">{r.transactionsCreated}</td>
                    <td className="px-5 py-3 text-right">{r.transactionsDuplicate}</td>
                    <td className="px-5 py-3 text-right text-[color:var(--warning)]">{r.transactionsUnmatched}</td>
                    <td className="px-5 py-3 text-right text-[color:var(--danger)]">{r.transactionsFailed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
