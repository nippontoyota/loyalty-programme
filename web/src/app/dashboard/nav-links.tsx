'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/dashboard', label: 'Home' },
  { href: '/dashboard/points', label: 'My Points' },
  { href: '/dashboard/tier', label: 'My Tier' },
  { href: '/dashboard/offers', label: 'Offers' },
  { href: '/dashboard/rewards', label: 'Rewards' },
  { href: '/dashboard/profile', label: 'Profile' },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto px-4 sm:px-6">
      {LINKS.map((link) => {
        const active = link.href === '/dashboard' ? pathname === link.href : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            className={`whitespace-nowrap rounded-t-lg px-3 py-2.5 text-sm font-medium transition ${
              active
                ? 'border-b-2 border-brand-accent text-white'
                : 'border-b-2 border-transparent text-white/60 hover:text-white'
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
