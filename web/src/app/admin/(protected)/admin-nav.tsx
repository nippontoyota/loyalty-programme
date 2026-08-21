'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { adminLogoutAction } from '../actions';
import type { AdminRole } from '../../../lib/data/current-admin';
import { NARROW_ROLE_PAGES } from '../../../lib/data/narrow-admin-roles';

const NAV_ITEMS: { href: string; label: string; roles?: AdminRole[] }[] = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/customers', label: 'Customers' },
  { href: '/admin/dealers', label: 'Showrooms', roles: ['SUPER_ADMIN'] },
  { href: '/admin/awards/sales-counter', label: 'Awards: Sales/Counter', roles: ['SUPER_ADMIN', 'LOYALTY_ADMIN'] },
  { href: '/admin/awards/utrust', label: 'Awards: UTRUST', roles: ['SUPER_ADMIN', 'LOYALTY_ADMIN'] },
  { href: '/admin/awards/insurance', label: 'Awards: Insurance', roles: ['SUPER_ADMIN', 'LOYALTY_ADMIN'] },
  { href: '/admin/offers', label: 'Offers' },
  { href: '/admin/rewards', label: 'Rewards' },
  { href: '/admin/configuration', label: 'Configuration', roles: ['SUPER_ADMIN'] },
  { href: '/admin/integration', label: 'Integration' },
  { href: '/admin/audit-logs', label: 'Audit Logs' },
  { href: '/admin/users', label: 'Users & Roles', roles: ['SUPER_ADMIN'] },
];

export function AdminNav({ name, role }: { name: string; role: AdminRole }) {
  const pathname = usePathname();

  // Narrow roles see only their own page — the layout enforces this
  // server-side too (see admin/(protected)/layout.tsx); this is just
  // the matching nav, not the actual access control.
  const narrowPage = NARROW_ROLE_PAGES[role];
  const items = narrowPage ? [{ href: narrowPage.path, label: narrowPage.label }] : NAV_ITEMS;

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-surface">
      <div className="border-b border-border p-5">
        <div className="text-sm font-semibold text-brand-navy">Nippon Toyota</div>
        <div className="text-xs text-foreground/50">Loyalty Admin</div>
      </div>

      <nav className="flex-1 space-y-0.5 p-3">
        {items.filter((item) => !('roles' in item) || !item.roles || (item.roles as AdminRole[]).includes(role)).map((item) => {
          const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`block rounded-lg px-3 py-2 text-sm font-medium transition ${
                active ? 'bg-brand-navy text-white' : 'text-foreground/70 hover:bg-background'
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border p-4">
        <div className="mb-2 text-sm font-medium text-brand-navy">{name}</div>
        <div className="mb-3 inline-block rounded-full bg-background px-2 py-0.5 text-xs text-foreground/60">{role}</div>
        <form action={adminLogoutAction}>
          <button type="submit" className="w-full rounded-lg border border-border px-3 py-2 text-sm text-foreground/70 hover:bg-background">
            Sign out
          </button>
        </form>
      </div>
    </aside>
  );
}
