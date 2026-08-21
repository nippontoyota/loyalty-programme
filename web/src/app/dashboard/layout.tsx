import { redirect } from 'next/navigation';
import { LogoutButton } from '../../components/logout-button';
import { getCurrentCustomerContext } from '../../lib/data/current-customer';
import { NavLinks } from './nav-links';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const context = await getCurrentCustomerContext();
  if (!context) redirect('/login');

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="bg-brand-navy text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-sm font-semibold">
              NT
            </div>
            <div>
              <p className="text-sm font-semibold leading-tight">Nippon Toyota Loyalty</p>
              <p className="text-xs text-white/60 leading-tight">{context.enteredName}</p>
            </div>
          </div>
          <LogoutButton />
        </div>
        <div className="mx-auto max-w-5xl">
          <NavLinks />
        </div>
      </header>

      {context.matchStatus === 'pending_review' && (
        <div className="bg-[color:var(--warning)]/10 border-b border-[color:var(--warning)]/30 px-4 py-3 text-center text-sm text-[color:var(--warning)] sm:px-6">
          We&apos;re still verifying your account against our records. Some details may be
          incomplete until this is done — this usually takes less than a business day.
        </div>
      )}

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
