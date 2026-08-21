import { STAFF_AWARD_ROLE_PAGES } from '../../../../../lib/data/staff-award-roles';
import { AwardForm } from '../award-form';

export default function UtrustAwardsPage() {
  const page = STAFF_AWARD_ROLE_PAGES.UTRUST!;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">{page.label}</h1>
        <p className="mt-1 text-sm text-foreground/60">Award loyalty points for used car referrals and trade-in repurchase bonuses.</p>
      </div>
      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <AwardForm categories={page.categories} />
      </div>
    </div>
  );
}
