import { fetchActiveTiers } from '../../../../../../src/lib/loyalty';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { listAllRewards } from '../../../../lib/data/admin-offers-rewards';
import { StatusBadge } from '../../../../components/status-badge';
import { ConfirmSubmitButton } from '../../../../components/confirm-submit-button';
import { RewardForm } from './reward-form';
import { setRewardStatusAction } from './actions';

const STATUS_CYCLE: Record<string, string> = { draft: 'active', active: 'inactive', inactive: 'active' };

export default async function AdminRewardsPage() {
  const db = getServiceRoleClient();
  const [rewards, tiers] = await Promise.all([listAllRewards(), fetchActiveTiers(db)]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Rewards</h1>
        <p className="mt-1 text-sm text-foreground/60">
          Redemption is staff-mediated, not customer self-service (Loyalty_Redemption_Plan.xlsx) — a customer never
          redeems here directly. Every active row below is a category a staff member can pick from on a customer&apos;s
          profile (<code>/admin/customers/[id]</code>, &quot;Redeem points&quot;) to deduct points in person at the
          showroom. The customer portal&apos;s Rewards page shows these same rows for reference only.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="mb-1 text-sm font-semibold text-brand-navy">New reward</h2>
        <p className="mb-3 text-xs text-foreground/60">
          A new row here becomes a live option in every admin&apos;s redemption category picker immediately.
        </p>
        <RewardForm tiers={tiers.map((t) => ({ id: t.id, name: t.name }))} />
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        {rewards.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No rewards yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Cap per redemption</th>
                  <th className="px-5 py-3">Eligible tier</th>
                  <th className="px-5 py-3">Availability</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {rewards.map((r) => (
                  <tr key={r.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3">
                      <div className="font-medium text-brand-navy">{r.name}</div>
                      {r.description && <div className="text-xs text-foreground/50">{r.description}</div>}
                    </td>
                    <td className="px-5 py-3 text-foreground/70">{r.requiredPoints.toLocaleString()} pts</td>
                    <td className="px-5 py-3 text-foreground/70">{r.eligibleTierName ? `${r.eligibleTierName}+` : 'All tiers'}</td>
                    <td className="px-5 py-3 text-foreground/70">
                      {r.quantityAvailable == null ? 'Unlimited' : `${r.quantityRedeemed} / ${r.quantityAvailable} redeemed`}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <form action={setRewardStatusAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="status" value={STATUS_CYCLE[r.status] ?? 'active'} />
                        <ConfirmSubmitButton
                          confirmMessage={`${r.status === 'active' ? 'Deactivate' : 'Activate'} "${r.name}"? ${r.status === 'active' ? 'It will disappear from every admin\'s redemption picker.' : ''}`}
                          className="text-xs font-medium text-brand-accent-text hover:underline"
                        >
                          {r.status === 'active' ? 'Deactivate' : 'Activate'}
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
