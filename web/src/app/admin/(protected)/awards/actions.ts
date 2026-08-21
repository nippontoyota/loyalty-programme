'use server';

import { loadConfigStore } from '../../../../../../src/lib/config';
import { normalizeMobile } from '../../../../../../src/lib/customer-matching';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { awardStaffPoints, STAFF_AWARD_EVENT_TYPES, type StaffAwardEventType } from '../../../../../../src/lib/loyalty';
import { searchCustomers } from '../../../../lib/data/admin-customers';
import { requireAdminRole, type AdminRole } from '../../../../lib/data/current-admin';
import { STAFF_AWARD_ROLE_PAGES, type StaffAwardCategory } from '../../../../lib/data/staff-award-roles';

export interface AwardPointsState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  /** Set on a mobile-lookup miss so the form can offer a name-search
   * fallback instead of a dead end — see award-form.tsx. */
  offerNameSearch?: boolean;
}

const AWARD_ROLES: AdminRole[] = ['SUPER_ADMIN', 'LOYALTY_ADMIN', 'SALES_COUNTER', 'UTRUST', 'INSURANCE'];

export interface CustomerNameSearchResult {
  id: string;
  name: string;
  primaryMobile: string;
}

/**
 * A mistyped mobile number used to be a dead end (awardPointsAction's
 * exact-match lookup just fails). This gives the same narrow award
 * roles a way to find the customer by name instead, without granting
 * them the full /admin/customers search page.
 */
export async function searchCustomerCandidatesAction(name: string): Promise<CustomerNameSearchResult[]> {
  await requireAdminRole(AWARD_ROLES);
  if (!name.trim()) return [];
  const { results } = await searchCustomers(name, 'name');
  return results.map((r) => ({ id: r.id, name: r.name, primaryMobile: r.primaryMobile }));
}

function allowedEventTypesForRole(role: AdminRole): StaffAwardEventType[] {
  // SUPER_ADMIN and LOYALTY_ADMIN can award any category — matches
  // their existing broad "point adjustments" authority (brief section
  // 25); the narrow roles are restricted to their own page's set.
  if (role === 'SUPER_ADMIN' || role === 'LOYALTY_ADMIN') return [...STAFF_AWARD_EVENT_TYPES];
  return STAFF_AWARD_ROLE_PAGES[role]?.categories.map((c: StaffAwardCategory) => c.eventType) ?? [];
}

export async function awardPointsAction(_prev: AwardPointsState, formData: FormData): Promise<AwardPointsState> {
  const admin = await requireAdminRole(AWARD_ROLES);

  const mobile = String(formData.get('mobile') ?? '').trim();
  const eventType = String(formData.get('eventType') ?? '') as StaffAwardEventType;
  const reference = String(formData.get('reference') ?? '').trim();

  const allowed = allowedEventTypesForRole(admin.role);
  if (!allowed.includes(eventType)) {
    return { status: 'error', message: 'You are not permitted to award this category.' };
  }
  if (!mobile) return { status: 'error', message: "Enter the customer's mobile number." };
  if (!reference) return { status: 'error', message: 'A reference is required — this is how duplicate awards are prevented.' };

  const db = getServiceRoleClient();

  try {
    const { data: customer, error } = await db
      .from('customers')
      .select('id, name')
      .eq('primary_mobile_normalized', normalizeMobile(mobile))
      .maybeSingle();
    if (error) return { status: 'error', message: error.message };
    if (!customer) {
      return {
        status: 'error',
        offerNameSearch: true,
        message: 'No customer found with that mobile number. Double-check the number, or search by name below — they may need to sign up for the loyalty portal first if neither works.',
      };
    }

    const config = await loadConfigStore(db);
    const result = await awardStaffPoints(db, config, {
      customerId: customer.id,
      eventType,
      reference,
      adminActor: admin.email,
    });

    if (result.kind === 'duplicate_reference') {
      return {
        status: 'error',
        message: 'This reference has already been used for this category — points were not awarded again.',
      };
    }

    return { status: 'success', message: `Awarded ${result.points} points to ${customer.name}.` };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Failed to award points.' };
  }
}
