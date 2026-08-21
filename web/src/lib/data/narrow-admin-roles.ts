// Page confinement for every narrow, single-purpose admin role — each
// is redirected back to exactly one page if it lands anywhere else in
// the admin portal (enforced in admin/(protected)/layout.tsx, and
// matched in admin-nav.tsx so the sidebar only shows that one link).
//
// This is deliberately separate from staff-award-roles.ts's
// STAFF_AWARD_ROLE_PAGES: that map also carries which award categories
// each of the three award roles can submit, which has no meaning for
// BRANCH_OPERATOR (every branch operator shares one role but a
// different branch, resolved from admin_users.home_dealer_id at
// request time, not from a static per-role table like this one).

import type { AdminRole } from './current-admin';

export interface NarrowRolePage {
  path: string;
  label: string;
}

export const NARROW_ROLE_PAGES: Partial<Record<AdminRole, NarrowRolePage>> = {
  SALES_COUNTER: { path: '/admin/awards/sales-counter', label: 'Sales/Counter Awards' },
  UTRUST: { path: '/admin/awards/utrust', label: 'UTRUST Awards' },
  INSURANCE: { path: '/admin/awards/insurance', label: 'Insurance Awards' },
  BRANCH_OPERATOR: { path: '/admin/integration/upload', label: 'Daily TopServ Upload' },
};
