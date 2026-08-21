import { getCurrentCustomerContext } from '../../../lib/data/current-customer';
import { getPointsHistory } from '../../../lib/data/dashboard';

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

const MOVEMENT_LABEL: Record<string, string> = {
  earning: 'Earned',
  redemption: 'Redeemed',
  expiry: 'Expired',
  adjustment: 'Adjustment',
  reversal: 'Reversed',
};

export default async function PointsHistoryPage() {
  const context = await getCurrentCustomerContext();
  if (!context?.customerId) {
    return <p className="text-sm text-foreground/60">Your points history will appear here once your account is verified.</p>;
  }

  const history = await getPointsHistory(context.customerId);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-brand-navy">Points history</h1>

      {history.length === 0 && (
        <p className="rounded-xl border border-border bg-surface p-6 text-center text-sm text-foreground/60">
          No point activity yet. Points from your next eligible service will appear here.
        </p>
      )}

      <div className="flex flex-col gap-3">
        {history.map((entry) => (
          <div key={entry.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-brand-navy">
                  {MOVEMENT_LABEL[entry.movementType] ?? entry.movementType}
                  {entry.categoryName ? ` — ${entry.categoryName}` : ''}
                  {entry.invoiceReference ? ` — Invoice #${entry.invoiceReference}` : ''}
                </p>
                <p className="mt-0.5 text-xs text-foreground/60">{formatDate(entry.createdAt)}</p>
                {entry.showroomName && <p className="mt-0.5 text-xs text-foreground/60">{entry.showroomName}</p>}
              </div>
              <p
                className={`text-lg font-semibold ${entry.points >= 0 ? 'text-[color:var(--success)]' : 'text-[color:var(--danger)]'}`}
              >
                {entry.points >= 0 ? '+' : ''}
                {entry.points.toLocaleString('en-IN')}
              </p>
            </div>

            {(entry.transactionAmount != null || entry.basePoints != null) && (
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 text-xs text-foreground/60">
                {entry.transactionAmount != null && <span>Bill amount: ₹{entry.transactionAmount.toLocaleString('en-IN')}</span>}
                {entry.basePoints != null && <span>Base points: {entry.basePoints}</span>}
                {entry.tierMultiplier != null && <span>Multiplier: {entry.tierMultiplier}x</span>}
                {entry.expiresAt && <span>Expires: {formatDate(entry.expiresAt)}</span>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
