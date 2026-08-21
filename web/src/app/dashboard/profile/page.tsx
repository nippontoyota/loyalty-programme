import { getServiceRoleClient } from '../../../../../src/lib/db';
import { getCurrentCustomerContext } from '../../../lib/data/current-customer';

export default async function ProfilePage() {
  const context = await getCurrentCustomerContext();
  if (!context) return null;

  let mobile: string | null = null;
  let enrolledAt: string | null = null;
  if (context.customerId) {
    const db = getServiceRoleClient();
    const { data } = await db.from('customers').select('primary_mobile, created_at').eq('id', context.customerId).maybeSingle();
    mobile = data?.primary_mobile ?? null;
    enrolledAt = data?.created_at ?? null;
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-brand-navy">Profile</h1>

      <div className="max-w-md rounded-xl border border-border bg-surface p-6">
        <dl className="flex flex-col gap-4">
          <div>
            <dt className="text-xs text-foreground/60">Name</dt>
            <dd className="mt-0.5 text-sm font-medium text-brand-navy">{context.enteredName}</dd>
          </div>
          <div>
            <dt className="text-xs text-foreground/60">Mobile number</dt>
            <dd className="mt-0.5 text-sm font-medium text-brand-navy">{mobile ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-foreground/60">Account status</dt>
            <dd className="mt-0.5 text-sm font-medium text-brand-navy capitalize">{context.matchStatus.replace('_', ' ')}</dd>
          </div>
          {enrolledAt && (
            <div>
              <dt className="text-xs text-foreground/60">Member since</dt>
              <dd className="mt-0.5 text-sm font-medium text-brand-navy">
                {new Date(enrolledAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}
