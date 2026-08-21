import { getCurrentCustomerContext } from '../../../lib/data/current-customer';
import { getAllTiersWithBenefits, getTierProgress } from '../../../lib/data/dashboard';

export default async function TierPage() {
  const context = await getCurrentCustomerContext();
  const tiers = await getAllTiersWithBenefits();
  const progress = context?.customerId ? await getTierProgress(context.customerId) : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold text-brand-navy">Loyalty tiers &amp; benefits</h1>
        {progress?.currentTier && (
          <p className="mt-1 text-sm text-foreground/60">
            You&apos;re currently <span className="font-medium text-brand-navy">{progress.currentTier.name}</span>.
            {progress.nextTier &&
              ` Spend ₹${progress.amountRemainingToNextTier?.toLocaleString('en-IN')} more this qualifying period to reach ${progress.nextTier.name}.`}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {tiers.map((tier) => {
          const isCurrent = progress?.currentTier?.id === tier.id;
          return (
            <div
              key={tier.id}
              className={`rounded-2xl border p-5 ${
                isCurrent ? 'border-brand-accent bg-brand-accent/5 ring-1 ring-brand-accent' : 'border-border bg-surface'
              }`}
            >
              {isCurrent && (
                <span className="mb-2 inline-block rounded-full bg-brand-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                  Your tier
                </span>
              )}
              <h2 className="text-lg font-semibold text-brand-navy">{tier.name}</h2>
              <p className="mt-1 text-sm text-foreground/60">₹{tier.annualSpendThreshold.toLocaleString('en-IN')}+ annual spend</p>
              <p className="mt-2 text-2xl font-bold text-brand-accent">{tier.multiplier}x</p>
              <p className="text-xs text-foreground/60">points multiplier</p>

              <ul className="mt-4 flex flex-col gap-1.5 text-sm text-foreground/80">
                {tier.benefits.map((benefit) => (
                  <li key={benefit} className="flex gap-2">
                    <span className="text-brand-accent">•</span>
                    {benefit}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
