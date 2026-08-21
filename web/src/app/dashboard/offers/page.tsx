import { getCurrentCustomerContext } from '../../../lib/data/current-customer';
import { getTierProgress } from '../../../lib/data/dashboard';
import { getActiveOffers } from '../../../lib/data/offers-rewards';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function OffersPage() {
  const context = await getCurrentCustomerContext();
  const tier = context?.customerId ? await getTierProgress(context.customerId) : null;
  const offers = await getActiveOffers(tier?.currentTier?.id ?? null);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-brand-navy">Current offers</h1>

      {offers.length === 0 && (
        <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-foreground/60">
          No active offers right now — check back soon.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {offers.map((offer) => (
          <div key={offer.id} className="rounded-xl border border-border bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold text-brand-navy">{offer.title}</h2>
              {offer.eligibleTierName && (
                <span className="whitespace-nowrap rounded-full bg-brand-accent/10 px-2 py-0.5 text-[11px] font-medium text-brand-accent-text">
                  {offer.eligibleTierName}+
                </span>
              )}
            </div>
            <p className="mt-2 text-sm text-foreground/70">{offer.description}</p>
            {offer.terms && <p className="mt-2 text-xs text-foreground/50">{offer.terms}</p>}
            {offer.endsAt && <p className="mt-3 text-xs text-foreground/50">Valid until {formatDate(offer.endsAt)}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
