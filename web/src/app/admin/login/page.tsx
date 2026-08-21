import { redirect } from 'next/navigation';
import { getCurrentAdminContext } from '../../../lib/data/current-admin';
import { LoginForm } from './login-form';

export default async function AdminLoginPage() {
  // Precise check (real admin_users lookup), not proxy.ts's coarse
  // "any Supabase Auth user" gate — see proxy.ts's header comment on
  // why that distinction matters here.
  const admin = await getCurrentAdminContext();
  if (admin) redirect('/admin');

  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-navy text-lg font-semibold text-white">
            NT
          </div>
          <h1 className="text-xl font-semibold text-brand-navy">Nippon Toyota Loyalty</h1>
          <p className="mt-1 text-sm text-foreground/60">Staff / admin portal</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <LoginForm />
        </div>

        <p className="mt-6 text-center text-xs text-foreground/50">
          Admin access is provisioned by request only — there is no self-signup.
        </p>
      </div>
    </main>
  );
}
