import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { getCurrentAdminContext } from '../../../../lib/data/current-admin';
import { StatusBadge } from '../../../../components/status-badge';
import { ConfirmSubmitButton } from '../../../../components/confirm-submit-button';
import { setAdminStatusAction } from './actions';

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  created_at: string;
  dealers: { name: string; branch_code: string } | null;
}

export default async function AdminUsersPage() {
  const db = getServiceRoleClient();
  const [me, { data, error }] = await Promise.all([
    getCurrentAdminContext(),
    db
      .from('admin_users')
      .select('id, name, email, role, status, created_at, dealers(name, branch_code)')
      .order('created_at', { ascending: true }),
  ]);
  if (error) throw new Error(error.message);
  const rows = data as unknown as AdminUserRow[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Users & roles</h1>
        <p className="mt-1 text-sm text-foreground/60">
          Admin access is provisioned via <code>scripts/create-admin.ts</code> — there is no in-app self-signup, by design.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-foreground/50">
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Email</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Branch</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className="border-b border-border last:border-0">
                  <td className="px-5 py-3 font-medium text-brand-navy">{u.name}</td>
                  <td className="px-5 py-3 text-foreground/70">{u.email}</td>
                  <td className="px-5 py-3 text-foreground/70">{u.role}</td>
                  <td className="px-5 py-3 text-foreground/70">
                    {u.dealers ? `${u.dealers.name} (${u.dealers.branch_code})` : '—'}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-5 py-3 text-right">
                    {u.id !== me?.adminId && (
                      <form action={setAdminStatusAction}>
                        <input type="hidden" name="id" value={u.id} />
                        <input type="hidden" name="status" value={u.status === 'active' ? 'disabled' : 'active'} />
                        <ConfirmSubmitButton
                          confirmMessage={`${u.status === 'active' ? 'Disable' : 'Enable'} admin access for ${u.name} (${u.email})?`}
                          className="text-xs font-medium text-brand-accent-text hover:underline"
                        >
                          {u.status === 'active' ? 'Disable' : 'Enable'}
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
