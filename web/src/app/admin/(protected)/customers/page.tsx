import Link from 'next/link';
import { listAllCustomers, searchCustomers, type CustomerSearchField } from '../../../../lib/data/admin-customers';
import { StatusBadge } from '../../../../components/status-badge';

const FIELDS: { value: CustomerSearchField; label: string }[] = [
  { value: 'name', label: 'Name' },
  { value: 'mobile', label: 'Mobile number' },
  { value: 'id', label: 'Customer ID' },
  { value: 'vehicle', label: 'Vehicle reg. / VIN' },
];

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; field?: string; page?: string }>;
}) {
  const { q = '', field: rawField = 'name', page: rawPage } = await searchParams;
  const field = (FIELDS.some((f) => f.value === rawField) ? rawField : 'name') as CustomerSearchField;
  const page = Math.max(1, Number(rawPage) || 1);
  const { results, total, pageSize } = q ? await searchCustomers(q, field, page) : await listAllCustomers(page);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function pageHref(targetPage: number): string {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (field !== 'name') params.set('field', field);
    params.set('page', String(targetPage));
    return `/admin/customers?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Customers</h1>
        <p className="mt-1 text-sm text-foreground/60">Search by name, mobile number, customer ID, or vehicle.</p>
      </div>

      <form className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="q" className="mb-1 block text-sm font-medium text-brand-navy">
            Search
          </label>
          <input
            id="q"
            name="q"
            defaultValue={q}
            placeholder="Search…"
            className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
          />
        </div>
        <div>
          <label htmlFor="field" className="mb-1 block text-sm font-medium text-brand-navy">
            Field
          </label>
          <select
            id="field"
            name="field"
            defaultValue={field}
            className="rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
          >
            {FIELDS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-lg bg-brand-navy px-5 py-2.5 font-medium text-white transition hover:bg-brand-navy-light">
          Search
        </button>
      </form>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        <div className="border-b border-border px-5 py-3 text-xs text-foreground/50">
          {q
            ? `${total} result${total === 1 ? '' : 's'} for "${q}"${totalPages > 1 ? ` — page ${page} of ${totalPages}` : ''}`
            : `${total} customer${total === 1 ? '' : 's'} total${totalPages > 1 ? ` — page ${page} of ${totalPages}` : ''}`}
        </div>
        {results.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">{q ? 'No customers found.' : 'No customers yet.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Mobile</th>
                  <th className="px-5 py-3">Home dealer</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {results.map((c) => (
                  <tr key={c.id} className="border-b border-border last:border-0 hover:bg-background">
                    <td className="px-5 py-3">
                      <Link href={`/admin/customers/${c.id}`} className="font-medium text-brand-navy hover:underline">
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-foreground/70">{c.primaryMobile}</td>
                    <td className="px-5 py-3 text-foreground/70">{c.homeDealerName ?? '—'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            {page > 1 ? (
              <Link href={pageHref(page - 1)} className="text-sm font-medium text-brand-accent-text hover:underline">
                ← Previous
              </Link>
            ) : (
              <span />
            )}
            <span className="text-xs text-foreground/50">
              Page {page} of {totalPages}
            </span>
            {page < totalPages ? (
              <Link href={pageHref(page + 1)} className="text-sm font-medium text-brand-accent-text hover:underline">
                Next →
              </Link>
            ) : (
              <span />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
