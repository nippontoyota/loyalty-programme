import { notFound } from 'next/navigation';
import { getCustomerLoyaltyBundle, getCustomerProfile } from '../../../../../lib/data/admin-customers';
import { listAllRewards } from '../../../../../lib/data/admin-offers-rewards';
import { StatusBadge } from '../../../../../components/status-badge';
import { AdjustmentForm } from './adjustment-form';
import { RedemptionForm } from './redemption-form';
import { ReversalForm } from './reversal-form';

function StatBlock({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-foreground/50">{label}</div>
      <div className="mt-0.5 text-lg font-semibold text-brand-navy">{value}</div>
    </div>
  );
}

export default async function AdminCustomerProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const profile = await getCustomerProfile(id);
  if (!profile) notFound();

  const { pointsSummary, tierSnapshot, expiringLots, ledgerHistory, invoices } = await getCustomerLoyaltyBundle(id);
  const allRewards = await listAllRewards();
  const redemptionCategories = allRewards
    .filter((r) => r.status === 'active')
    .map((r) => ({ id: r.id, name: r.name, cap: r.requiredPoints }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">{profile.name}</h1>
        <p className="mt-1 text-sm text-foreground/60">
          {profile.primaryMobile} · Customer since {new Date(profile.createdAt).toLocaleDateString()} · {profile.status}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6 lg:grid-cols-3">
        <div className="col-span-2 rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold text-brand-navy">Loyalty summary</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatBlock label="Available" value={pointsSummary.availablePoints} />
            <StatBlock label="Lifetime earned" value={pointsSummary.lifetimeEarnedPoints} />
            <StatBlock label="Redeemed" value={pointsSummary.redeemedPoints} />
            <StatBlock label="Expired" value={pointsSummary.expiredPoints} />
          </div>
          <div className="mt-5 border-t border-border pt-4">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-brand-navy">
                {tierSnapshot.currentTier?.name ?? 'No tier yet'} ({tierSnapshot.multiplier}x)
              </span>
              {tierSnapshot.nextTier && (
                <span className="text-foreground/60">
                  ₹{tierSnapshot.amountRemainingToNextTier?.toLocaleString()} to {tierSnapshot.nextTier.name}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-foreground/50">
              Qualifying spend: ₹{tierSnapshot.qualifyingSpend.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Vehicles</h2>
          {profile.vehicles.length === 0 ? (
            <p className="text-sm text-foreground/50">None on file.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {profile.vehicles.map((v) => (
                <li key={v.id}>
                  <div className="font-medium text-brand-navy">{v.registrationNumber}</div>
                  <div className="text-xs text-foreground/50">
                    {[v.make, v.model].filter(Boolean).join(' ') || '—'}
                    {v.vin ? ` · ${v.vin}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {expiringLots.length > 0 && (
        <div className="rounded-2xl border border-[color:var(--warning)]/30 bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-[color:var(--warning)]">Expiring soon</h2>
          <ul className="space-y-1 text-sm">
            {expiringLots.map((l) => (
              <li key={l.id} className="flex justify-between text-foreground/70">
                <span>{l.remainingPoints} points</span>
                <span>expires {new Date(l.expiresAt).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-brand-navy">Manual adjustment</h2>
          <AdjustmentForm customerId={profile.id} />
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-semibold text-brand-navy">Redeem points</h2>
          <p className="mb-3 text-xs text-foreground/50">
            For in-person redemptions at the showroom — pick the category the customer is redeeming against.
          </p>
          <RedemptionForm customerId={profile.id} categories={redemptionCategories} />
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        <h2 className="border-b border-border p-5 text-sm font-semibold text-brand-navy">Point ledger</h2>
        {ledgerHistory.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No point activity yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Description</th>
                  <th className="px-5 py-3 text-right">Points</th>
                </tr>
              </thead>
              <tbody>
                {ledgerHistory.map((h) => (
                  <tr key={h.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3 text-foreground/60">{new Date(h.createdAt).toLocaleDateString()}</td>
                    <td className="px-5 py-3 text-foreground/70">{h.movementType}</td>
                    <td className="px-5 py-3 text-foreground/70">{h.description}</td>
                    <td className={`px-5 py-3 text-right font-medium ${h.points >= 0 ? 'text-[color:var(--success)]' : 'text-[color:var(--danger)]'}`}>
                      {h.points >= 0 ? '+' : ''}
                      {h.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        <h2 className="border-b border-border p-5 text-sm font-semibold text-brand-navy">Invoice history</h2>
        {invoices.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No invoices yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Invoice</th>
                  <th className="px-5 py-3">Dealer</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3 text-foreground/60">{new Date(inv.occurredAt).toLocaleDateString()}</td>
                    <td className="px-5 py-3 text-foreground/70">{inv.externalReference ?? '—'}</td>
                    <td className="px-5 py-3 text-foreground/70">{inv.dealerName ?? '—'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-brand-navy">₹{inv.amount.toLocaleString()}</td>
                    <td className="px-5 py-3 text-right">
                      {inv.status === 'posted' && <ReversalForm customerId={profile.id} transactionId={inv.id} />}
                    </td>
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
