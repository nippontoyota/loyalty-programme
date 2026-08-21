// Shared status pill — extracted from the pattern /admin/configuration
// already used (Confirmed / TBD), applied everywhere else a bare status
// word was previously plain gray text (Offers, Rewards, Dealers, Users).

const TONE_CLASSES: Record<'success' | 'warning' | 'danger' | 'neutral', string> = {
  success: 'bg-[color:var(--success)]/10 text-[color:var(--success)]',
  warning: 'bg-[color:var(--warning)]/10 text-[color:var(--warning)]',
  danger: 'bg-[color:var(--danger)]/10 text-[color:var(--danger)]',
  neutral: 'bg-foreground/10 text-foreground/60',
};

const STATUS_TONE: Record<string, keyof typeof TONE_CLASSES> = {
  active: 'success',
  confirmed: 'success',
  posted: 'success',
  matched: 'success',
  completed: 'success',
  draft: 'neutral',
  new_customer: 'neutral',
  inactive: 'neutral',
  deactivated: 'neutral',
  unlimited: 'neutral',
  pending: 'warning',
  pending_review: 'warning',
  expired: 'danger',
  cancelled: 'danger',
  reversed: 'danger',
  disabled: 'danger',
  failed: 'danger',
};

function label(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONE[status.toLowerCase()] ?? 'neutral';
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}>
      {label(status)}
    </span>
  );
}
