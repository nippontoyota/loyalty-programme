import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { StatusBadge } from '../../../../components/status-badge';
import { ConfirmSubmitButton } from '../../../../components/confirm-submit-button';
import { DealerForm } from './dealer-form';
import { setDealerStatusAction } from './actions';

interface DealerRow {
  id: string;
  name: string;
  branch_code: string;
  location: string | null;
  status: string;
}

export default async function AdminDealersPage() {
  const db = getServiceRoleClient();
  const { data, error } = await db.from('dealers').select('id, name, branch_code, location, status').order('name');
  if (error) throw new Error(error.message);
  const dealers = data as DealerRow[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Showrooms</h1>
        <p className="mt-1 text-sm text-foreground/60">
          Branch code must match exactly what TopServ exports use for that showroom — TopServ sync resolves invoices to a
          showroom by this code and will fail for any branch that isn&apos;t listed here.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-brand-navy">Add showroom</h2>
        <DealerForm />
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        {dealers.length === 0 ? (
          <p className="p-5 text-sm text-foreground/50">No showrooms yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Branch code</th>
                  <th className="px-5 py-3">Location</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {dealers.map((d) => (
                  <tr key={d.id} className="border-b border-border last:border-0">
                    <td className="px-5 py-3 font-medium text-brand-navy">{d.name}</td>
                    <td className="px-5 py-3 font-mono text-xs text-foreground/70">{d.branch_code}</td>
                    <td className="px-5 py-3 text-foreground/70">{d.location ?? '—'}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <form action={setDealerStatusAction}>
                        <input type="hidden" name="id" value={d.id} />
                        <input type="hidden" name="status" value={d.status === 'active' ? 'inactive' : 'active'} />
                        <ConfirmSubmitButton
                          confirmMessage={`${d.status === 'active' ? 'Deactivate' : 'Activate'} showroom "${d.name}"? ${d.status === 'active' ? 'TopServ sync will fail for this branch until reactivated.' : ''}`}
                          className="text-xs font-medium text-brand-accent-text hover:underline"
                        >
                          {d.status === 'active' ? 'Deactivate' : 'Activate'}
                        </ConfirmSubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
