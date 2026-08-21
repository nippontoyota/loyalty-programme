import Link from 'next/link';
import { getCurrentCustomerContext } from '../../lib/data/current-customer';
import { getExpiringSoonLots, getPointsSummary, getRedemptionConversionRate, getTierProgress } from '../../lib/data/dashboard';
import { getActiveRewards } from '../../lib/data/offers-rewards';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default async function DashboardHomePage() {
  const context = await getCurrentCustomerContext();
  if (!context) return null;

  if (!context.customerId) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-8 text-center">
        <h1 className="text-lg font-semibold text-brand-navy">Verifying your account</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-foreground/60">
          We couldn&apos;t automatically confirm your identity against our service records. An
          administrator is reviewing your account — your dashboard will be ready once that&apos;s
          done.
        </p>
      </div>
    );
  }

  const tier = await getTierProgress(context.customerId);
  const [summary, expiringSoon, conversionRate, rewards] = await Promise.all([
    getPointsSummary(context.customerId),
    getExpiringSoonLots(context.customerId),
    getRedemptionConversionRate(),
    getActiveRewards(tier.currentTier?.id ?? null),
  ]);

  const expiringTotal = expiringSoon.reduce((sum, lot) => sum + lot.remainingPoints, 0);
  const nextExpiry = expiringSoon[0];
  const rupeeValue = Math.round(summary.availablePoints * conversionRate);
  const categoryNames = rewards.slice(0, 3).map((r) => r.name);

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl bg-brand-navy p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-white/60">Your tier</p>
            <p className="mt-1 text-3xl font-semibold" style={{ color: 'var(--brand-accent-light)' }}>
              {tier.currentTier?.name.toUpperCase() ?? 'MEMBER'}
            </p>
            <p className="mt-1 text-sm text-white/70">{tier.multiplier}x points on every eligible service</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-white/60">Available points</p>
            <p className="mt-1 text-4xl font-bold">{summary.availablePoints.toLocaleString('en-IN')}</p>
            <p className="mt-0.5 text-sm text-white/70">≈ ₹{rupeeValue.toLocaleString('en-IN')}</p>
          </div>
        </div>

        {tier.nextTier && (
          <div className="mt-6">
            <div className="flex justify-between text-xs text-white/70">
              <span>
                ₹{tier.qualifyingSpend.toLocaleString('en-IN')} of ₹
                {tier.nextTier.annualSpendThreshold.toLocaleString('en-IN')} toward {tier.nextTier.name}
              </span>
              <span>₹{tier.amountRemainingToNextTier?.toLocaleString('en-IN')} to go</span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${Math.round((tier.progressToNextTier ?? 0) * 100)}%`,
                  background: 'var(--brand-accent)',
                }}
              />
            </div>
          </div>
        )}
        {!tier.nextTier && tier.currentTier && (
          <p className="mt-6 text-sm text-white/70">You&apos;ve reached our highest tier — thank you for your loyalty.</p>
        )}
      </section>

      {summary.availablePoints > 0 && (
        <Link
          href="/dashboard/rewards"
          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 text-sm transition hover:border-brand-accent"
        >
          <span className="text-foreground/80">
            <span className="font-semibold text-brand-navy">{summary.availablePoints.toLocaleString('en-IN')} points</span> ≈ ₹
            {rupeeValue.toLocaleString('en-IN')} toward{' '}
            {categoryNames.length > 0 ? `${categoryNames.join(', ')} and more` : 'your next visit'} — ask your Service Advisor
          </span>
          <span className="whitespace-nowrap text-brand-accent-text">See all →</span>
        </Link>
      )}

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Lifetime earned" value={summary.lifetimeEarnedPoints} />
        <StatCard label="Redeemed" value={summary.redeemedPoints} />
        <StatCard label="Expired" value={summary.expiredPoints} />
        <StatCard label="Expiring soon" value={expiringTotal} tone={expiringTotal > 0 ? 'warning' : 'default'} />
      </section>

      {nextExpiry && (
        <section className="rounded-xl border border-[color:var(--warning)]/30 bg-[color:var(--warning)]/5 p-4">
          <p className="text-sm text-[color:var(--warning)]">
            <span className="font-semibold">{expiringTotal.toLocaleString('en-IN')} points expiring soon.</span>{' '}
            Your next batch of {nextExpiry.remainingPoints.toLocaleString('en-IN')} points expires on{' '}
            {formatDate(nextExpiry.expiresAt)}.
          </p>
        </section>
      )}
    </div>
  );
}

function StatCard({ label, value, tone = 'default' }: { label: string; value: number; tone?: 'default' | 'warning' }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-xs text-foreground/60">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold ${tone === 'warning' ? 'text-[color:var(--warning)]' : 'text-brand-navy'}`}
      >
        {value.toLocaleString('en-IN')}
      </p>
    </div>
  );
}
