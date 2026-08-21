import { getCurrentCustomerContext } from '../../../lib/data/current-customer';
import { getRedemptionConversionRate, getTierProgress } from '../../../lib/data/dashboard';
import { getActiveRewards } from '../../../lib/data/offers-rewards';

export default async function RewardsPage() {
  const context = await getCurrentCustomerContext();
  const tier = context?.customerId ? await getTierProgress(context.customerId) : null;
  const [rewards, conversionRate] = await Promise.all([
    getActiveRewards(tier?.currentTier?.id ?? null),
    getRedemptionConversionRate(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-brand-navy">Rewards</h1>

      <div className="rounded-xl border border-border bg-surface p-4 text-sm text-foreground/70">
        These points can be redeemed at the showroom — just ask your Service Advisor to apply them against one of
        the categories below during your visit.
      </div>

      {rewards.length === 0 && (
        <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-foreground/60">
          No redemption categories available right now — check back soon.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {rewards.map((reward) => (
          <div key={reward.id} className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold text-brand-navy">{reward.name}</h2>
              {reward.eligibleTierName && (
                <span className="whitespace-nowrap rounded-full bg-brand-accent/10 px-2 py-0.5 text-[11px] font-medium text-brand-accent-text">
                  {reward.eligibleTierName}+
                </span>
              )}
            </div>
            {reward.description && <p className="mt-2 text-sm text-foreground/70">{reward.description}</p>}
            <p className="mt-3 text-lg font-bold text-brand-navy">
              Up to {reward.cap.toLocaleString('en-IN')} pts{' '}
              <span className="text-sm font-normal text-foreground/60">
                (≈ ₹{Math.round(reward.cap * conversionRate).toLocaleString('en-IN')})
              </span>
            </p>
            {reward.terms && <p className="mt-1 text-xs text-foreground/50">{reward.terms}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
