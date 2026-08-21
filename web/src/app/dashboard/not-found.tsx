import Link from 'next/link';

export default function DashboardNotFound() {
  return (
    <div className="rounded-2xl border border-border bg-surface p-8 text-center">
      <h1 className="text-lg font-semibold text-brand-navy">Page not found</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-foreground/60">
        That page doesn&apos;t exist. Your points and account are unaffected.
      </p>
      <Link
        href="/dashboard"
        className="mt-4 inline-block rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
