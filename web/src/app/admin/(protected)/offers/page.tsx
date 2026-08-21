import { fetchActiveTiers } from '../../../../../../src/lib/loyalty';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { listAllOffers } from '../../../../lib/data/admin-offers-rewards';
import { StatusBadge } from '../../../../components/status-badge';
import { ConfirmSubmitButton } from '../../../../components/confirm-submit-button';
import { OfferForm } from './offer-form';
import { setOfferStatusAction } from './actions';

const STATUS_CYCLE: Record<string, string> = { draft: 'active', active: 'deactivated', deactivated: 'active', expired: 'active' };

export default async function AdminOffersPage() {
  const db = getServiceRoleClient();
  const [offers, tiers] = await Promise.all([listAllOffers(), fetchActiveTiers(db)]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Offers</h1>
        <p className="mt-1 text-sm text-foreground/60">Visible to customers on the Offers page when active and within date range.</p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-brand-navy">New offer</h2>
        <OfferForm tiers={tiers.map((t) => ({ id: t.id, name: t.name }))} />
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        {offers.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No offers yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Title</th>
                  <th className="px-5 py-3">Eligible tier</th>
                  <th className="px-5 py-3">Window</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {offers.map((o) => (
                  <tr key={o.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3">
                      <div className="font-medium text-brand-navy">{o.title}</div>
                      <div className="text-xs text-foreground/50">{o.description}</div>
                    </td>
                    <td className="px-5 py-3 text-foreground/70">{o.eligibleTierName ? `${o.eligibleTierName}+` : 'All tiers'}</td>
                    <td className="px-5 py-3 text-xs text-foreground/60">
                      {o.startsAt ? new Date(o.startsAt).toLocaleDateString() : '—'} – {o.endsAt ? new Date(o.endsAt).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <form action={setOfferStatusAction}>
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="status" value={STATUS_CYCLE[o.status] ?? 'active'} />
                        <ConfirmSubmitButton
                          confirmMessage={`${o.status === 'active' ? 'Deactivate' : 'Activate'} "${o.title}"?`}
                          className="text-xs font-medium text-brand-accent-text hover:underline"
                        >
                          {o.status === 'active' ? 'Deactivate' : 'Activate'}
                        </ConfirmSubmitButton>
                      </form>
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
