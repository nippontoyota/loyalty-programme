import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { getCurrentAdminContext } from '../../../lib/data/current-admin';
import { NARROW_ROLE_PAGES } from '../../../lib/data/narrow-admin-roles';
import { AdminNav } from './admin-nav';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await getCurrentAdminContext();
  if (!admin) redirect('/admin/login');

  // Narrow roles (SALES_COUNTER/UTRUST/INSURANCE/BRANCH_OPERATOR) are
  // confined to their own single page — enforced here, not just hidden
  // from nav, since a role check purely in the sidebar isn't real
  // access control.
  const narrowPage = NARROW_ROLE_PAGES[admin.role];
  if (narrowPage) {
    const pathname = (await headers()).get('x-pathname') ?? '';
    if (!pathname.startsWith(narrowPage.path)) redirect(narrowPage.path);
  }

  return (
    <div className="flex min-h-screen bg-background">
      <AdminNav name={admin.name} role={admin.role} />
      <main className="flex-1 p-6 lg:p-8">{children}</main>
    </div>
  );
}
