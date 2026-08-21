'use client';

export default function DashboardError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-border bg-surface p-8 text-center">
      <h1 className="text-lg font-semibold text-brand-navy">Something went wrong</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-foreground/60">
        We couldn&apos;t load this page. Your points and account are safe — try again, and if it keeps happening,
        contact your Service Advisor.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light"
      >
        Try again
      </button>
    </div>
  );
}
