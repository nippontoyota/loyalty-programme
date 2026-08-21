import Link from 'next/link';
import { getServiceRoleClient } from '../../../../../../src/lib/db';

interface AuditLogRow {
  id: string;
  actor_type: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  created_at: string;
}

const PAGE_SIZE = 50;

/** points_ledger/transactions audit entries carry the customer id in
 * `after.customerId` (see adjust.ts, redemption.ts, and the reversal
 * action) — `customers` entries use entity_id directly. Everything else
 * (offers, rewards, dealers, admin_users) has no customer to link to. */
function resolveCustomerId(row: AuditLogRow): string | null {
  if (row.entity_type === 'customers') return row.entity_id;
  if (row.entity_type === 'points_ledger' || row.entity_type === 'transactions') {
    const customerId = (row.after as { customerId?: unknown } | null)?.customerId;
    return typeof customerId === 'string' ? customerId : null;
  }
  return null;
}

export default async function AdminAuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ actor?: string; action?: string; page?: string }>;
}) {
  const { actor = '', action = '', page: rawPage } = await searchParams;
  const page = Math.max(1, Number(rawPage) || 1);
  const from = (page - 1) * PAGE_SIZE;

  const db = getServiceRoleClient();
  let query = db
    .from('audit_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (actor) query = query.ilike('actor', `%${actor}%`);
  if (action) query = query.ilike('action', `%${action}%`);

  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  const rows = data as AuditLogRow[];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function pageHref(targetPage: number): string {
    const params = new URLSearchParams();
    if (actor) params.set('actor', actor);
    if (action) params.set('action', action);
    params.set('page', String(targetPage));
    return `/admin/audit-logs?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Audit logs</h1>
        <p className="mt-1 text-sm text-foreground/60">Every admin-consequential action, append-only.</p>
      </div>

      <form className="flex flex-wrap gap-3 rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <input
          name="actor"
          defaultValue={actor}
          placeholder="Filter by actor (email)"
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
        <input
          name="action"
          defaultValue={action}
          placeholder="Filter by action (e.g. points.adjust)"
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white hover:bg-brand-navy-light">
          Filter
        </button>
      </form>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        {rows.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No matching audit entries.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">When</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Entity</th>
                  <th className="px-5 py-3">Reason</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const customerId = resolveCustomerId(r);
                  return (
                    <tr key={r.id} className="border-b border-border last:border-0">
                      <td className="px-5 py-3 text-foreground/60">{new Date(r.created_at).toLocaleString()}</td>
                      <td className="px-5 py-3 text-foreground/70">{r.actor}</td>
                      <td className="px-5 py-3 font-mono text-xs text-brand-navy">{r.action}</td>
                      <td className="px-5 py-3 text-foreground/70">
                        {customerId ? (
                          <Link href={`/admin/customers/${customerId}`} className="font-medium text-brand-accent-text hover:underline">
                            {r.entity_type}
                            {r.entity_id ? ` · ${r.entity_id.slice(0, 8)}…` : ''}
                          </Link>
                        ) : (
                          <>
                            {r.entity_type}
                            {r.entity_id ? ` · ${r.entity_id.slice(0, 8)}…` : ''}
                          </>
                        )}
                      </td>
                      <td className="px-5 py-3 text-foreground/60">{r.reason ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="text-sm font-medium text-brand-accent-text hover:underline">
                ← Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-xs text-foreground/50">
              Page {page} of {totalPages} ({total} total)
            </span>
            {page < totalPages ? (
              <Link href={pageHref(page + 1)} className="text-sm font-medium text-brand-accent-text hover:underline">
                Next →
              </Link>
            ) : (
              <span />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
