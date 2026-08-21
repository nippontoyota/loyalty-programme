// Mirrors current-customer.ts's pattern: the ONLY place an admin page/
// action may resolve "who is this admin and what role do they have".
// Never trust a client-supplied admin id or role — always re-derive
// from the verified Supabase session.
//
// Per migration 0007's own note: there is no RLS yet, so this
// application-level check IS the authorization boundary, not a
// convenience layer on top of one. Every admin Server Action must call
// requireAdminRole (or getCurrentAdminContext directly), not just the
// page component — proxy.ts only checks "is there a session at all".

import { getServiceRoleClient } from '../../../../src/lib/db';
import { createClient as createServerSupabaseClient } from '../supabase/server';

export type AdminRole =
  | 'SUPER_ADMIN'
  | 'LOYALTY_ADMIN'
  | 'VIEW_ONLY'
  // Narrow, single-purpose roles (migration 0013) — each sees only its
  // own staff-award page (src/lib/data/staff-award-roles.ts), nothing
  // else in the admin portal.
  | 'SALES_COUNTER'
  | 'UTRUST'
  | 'INSURANCE'
  // Narrow role (migration 0015) confined to /admin/integration/upload
  // for exactly one branch — see NARROW_ROLE_PAGES. Unlike the three
  // above, every BRANCH_OPERATOR shares this one role but a different
  // branch, via homeDealerId below rather than a static per-role page.
  | 'BRANCH_OPERATOR';

export interface CurrentAdminContext {
  adminId: string;
  name: string;
  email: string;
  role: AdminRole;
  /** Which branch this admin is locked to, for BRANCH_OPERATOR (null for
   * every other role — the placeholder column from migration 0007, now
   * used for the first time). */
  homeDealerId: string | null;
}

export async function getCurrentAdminContext(): Promise<CurrentAdminContext | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const db = getServiceRoleClient();
  const { data: admin, error } = await db
    .from('admin_users')
    .select('id, name, email, role, status, home_dealer_id')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (error) throw new Error(`Failed to load admin_users for authenticated user: ${error.message}`);
  if (!admin || admin.status !== 'active') return null;

  return {
    adminId: admin.id,
    name: admin.name,
    email: admin.email,
    role: admin.role as AdminRole,
    homeDealerId: admin.home_dealer_id,
  };
}

/**
 * Throws if the current session isn't an active admin, or isn't one of
 * `allowedRoles`. Call at the top of every admin Server Action — page-
 * level checks alone aren't enough since Server Functions are directly
 * reachable over POST (see Next.js's own warning on this).
 */
export async function requireAdminRole(allowedRoles: AdminRole[]): Promise<CurrentAdminContext> {
  const admin = await getCurrentAdminContext();
  if (!admin) throw new Error('Not authenticated as an admin.');
  if (!allowedRoles.includes(admin.role)) {
    throw new Error(`Role '${admin.role}' is not permitted to perform this action (requires one of: ${allowedRoles.join(', ')}).`);
  }
  return admin;
}
