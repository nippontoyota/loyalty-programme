export default function AuditLogsLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-live="polite">
      <div className="h-8 w-40 animate-pulse rounded-lg bg-brand-navy/10" />
      <div className="h-16 animate-pulse rounded-2xl border border-border bg-surface" />
      <div className="h-64 animate-pulse rounded-2xl border border-border bg-surface" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
