import Link from 'next/link';
import { loadConfigStore } from '../../../../../src/lib/config';
import { getServiceRoleClient } from '../../../../../src/lib/db';
import { getAdminDashboardStats } from '../../../lib/data/admin-stats';

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-foreground/50">{label}</div>
      <div className="mt-1 text-2xl font-semibold text-brand-navy">{value}</div>
      {sub && <div className="mt-1 text-xs text-foreground/50">{sub}</div>}
    </div>
  );
}

const NEEDS_ATTENTION_LABEL: Record<string, string> = {
  large_adjustment: 'Large adjustment',
  negative_balance: 'Negative balance',
  repeat_adjustment: 'Repeat adjustments',
};

export default async function AdminDashboardPage() {
  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);
  const stats = await getAdminDashboardStats(db, config);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Dashboard</h1>
        <p className="mt-1 text-sm text-foreground/60">Program-wide loyalty status.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total customers" value={stats.totalCustomers} sub={`${stats.activeCustomers} active`} />
        <StatCard label="Points issued" value={stats.pointsIssued.toLocaleString()} />
        <StatCard label="Points redeemed" value={stats.pointsRedeemed.toLocaleString()} />
        <StatCard label="Points expired" value={stats.pointsExpired.toLocaleString()} />
        <StatCard
          label="Points adjusted (net)"
          value={`${stats.pointsAdjustedNet >= 0 ? '+' : ''}${stats.pointsAdjustedNet.toLocaleString()}`}
          sub="Manual admin corrections"
        />
        <StatCard label="Expiring soon (30d)" value={stats.pointsExpiringSoon.toLocaleString()} />
        <StatCard label="Total qualifying spend" value={`₹${stats.totalQualifyingSpend.toLocaleString()}`} />
        <StatCard
          label="Unmatched TopServ invoices"
          value={stats.pendingUnmatchedCount}
          sub={stats.pendingUnmatchedCount > 0 ? 'Needs review' : undefined}
        />
        <StatCard
          label="Last integration run"
          value={stats.lastIntegrationRun ? stats.lastIntegrationRun.status : 'Never run'}
          sub={stats.lastIntegrationRun ? new Date(stats.lastIntegrationRun.runStartedAt).toLocaleString() : undefined}
        />
      </div>

      {stats.needsAttention.length > 0 && (
        <div className="rounded-2xl border border-[color:var(--warning)]/30 bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-[color:var(--warning)]">
            Needs attention ({stats.needsAttention.length})
          </h2>
          <ul className="divide-y divide-border">
            {stats.needsAttention.map((item, i) => (
              <li key={`${item.kind}-${item.customerId}-${i}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                <div>
                  <span className="mr-2 rounded-full bg-[color:var(--warning)]/10 px-2 py-0.5 text-xs font-medium text-[color:var(--warning)]">
                    {NEEDS_ATTENTION_LABEL[item.kind]}
                  </span>
                  <Link href={`/admin/customers/${item.customerId}`} className="font-medium text-brand-navy hover:underline">
                    {item.customerName}
                  </Link>
                  <span className="text-foreground/60"> — {item.detail}</span>
                </div>
                {item.occurredAt && <span className="whitespace-nowrap text-xs text-foreground/50">{new Date(item.occurredAt).toLocaleString()}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Tier distribution</h2>
          {Object.keys(stats.tierDistribution).length === 0 ? (
            <p className="text-sm text-foreground/50">No customers yet.</p>
          ) : (
            <ul className="space-y-2">
              {Object.entries(stats.tierDistribution).map(([tier, count]) => (
                <li key={tier} className="flex items-center justify-between text-sm">
                  <span className="text-foreground/70">{tier}</span>
                  <span className="font-medium text-brand-navy">{count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Recent transactions</h2>
          {stats.recentTransactions.length === 0 ? (
            <p className="text-sm text-foreground/50">No transactions yet.</p>
          ) : (
            <ul className="space-y-2">
              {stats.recentTransactions.map((t) => (
                <li key={t.id} className="flex items-center justify-between text-sm">
                  <span className="text-foreground/70">
                    {t.customerName} · {t.dealerName}
                  </span>
                  <span className="font-medium text-brand-navy">₹{t.amount.toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
