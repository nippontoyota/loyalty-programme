// Admin-side customer search + profile. Reuses the same data functions
// the customer portal uses for points/tier (dashboard.ts) rather than
// duplicating that logic — the only genuinely admin-only pieces here
// are search-across-all-customers and the invoice/transaction list.

import { getServiceRoleClient } from '../../../../src/lib/db';
import { loadConfigStore } from '../../../../src/lib/config';
import { getCustomerTierSnapshot } from '../../../../src/lib/loyalty';
import { normalizeMobile } from '../../../../src/lib/customer-matching';
import { getExpiringSoonLots, getPointsHistory, getPointsSummary } from './dashboard';

export type CustomerSearchField = 'name' | 'mobile' | 'id' | 'vehicle';

export interface CustomerSearchResult {
  id: string;
  name: string;
  primaryMobile: string;
  status: string;
  homeDealerName: string | null;
}

export interface PagedCustomerResults {
  results: CustomerSearchResult[];
  total: number;
  page: number;
  pageSize: number;
}

export const CUSTOMER_PAGE_SIZE = 25;

function mapCustomerRows(data: any[]): CustomerSearchResult[] {
  return data.map((c) => ({
    id: c.id,
    name: c.name,
    primaryMobile: c.primary_mobile,
    status: c.status,
    homeDealerName: c.dealers?.name ?? null,
  }));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** No-query default for the customer list page — most recently created first. */
export async function listAllCustomers(page = 1, pageSize = CUSTOMER_PAGE_SIZE): Promise<PagedCustomerResults> {
  const db = getServiceRoleClient();
  const from = (page - 1) * pageSize;
  const { data, error, count } = await db
    .from('customers')
    .select('id, name, primary_mobile, status, dealers(name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, from + pageSize - 1);
  if (error) throw new Error(`Failed to list customers: ${error.message}`);

  return { results: mapCustomerRows(data as any[]), total: count ?? 0, page, pageSize };
}

export async function searchCustomers(
  query: string,
  field: CustomerSearchField,
  page = 1,
  pageSize = CUSTOMER_PAGE_SIZE
): Promise<PagedCustomerResults> {
  const db = getServiceRoleClient();
  const trimmed = query.trim();
  if (!trimmed) return { results: [], total: 0, page, pageSize };

  let customerIds: string[] | null = null;

  if (field === 'vehicle') {
    const { data, error } = await db
      .from('vehicles')
      .select('customer_id')
      .or(`registration_number.ilike.%${trimmed}%,vin.ilike.%${trimmed}%`);
    if (error) throw new Error(`Vehicle search failed: ${error.message}`);
    customerIds = [...new Set((data as { customer_id: string }[]).map((v) => v.customer_id))];
    if (customerIds.length === 0) return { results: [], total: 0, page, pageSize };
  }

  const from = (page - 1) * pageSize;
  let q = db.from('customers').select('id, name, primary_mobile, status, dealers(name)', { count: 'exact' }).range(from, from + pageSize - 1);

  if (field === 'name') {
    q = q.ilike('name', `%${trimmed}%`);
  } else if (field === 'mobile') {
    q = q.eq('primary_mobile_normalized', normalizeMobile(trimmed));
  } else if (field === 'id') {
    if (!UUID_RE.test(trimmed)) return { results: [], total: 0, page, pageSize };
    q = q.eq('id', trimmed);
  } else if (customerIds) {
    q = q.in('id', customerIds);
  }

  const { data, error, count } = await q;
  if (error) throw new Error(`Customer search failed: ${error.message}`);

  return { results: mapCustomerRows(data as any[]), total: count ?? 0, page, pageSize };
}

export interface CustomerProfile {
  id: string;
  name: string;
  primaryMobile: string;
  alternateMobile: string | null;
  status: string;
  createdAt: string;
  vehicles: { id: string; registrationNumber: string; vin: string | null; make: string | null; model: string | null }[];
}

export async function getCustomerProfile(customerId: string): Promise<CustomerProfile | null> {
  const db = getServiceRoleClient();

  const { data: customer, error } = await db
    .from('customers')
    .select('id, name, primary_mobile, alternate_mobile, status, created_at')
    .eq('id', customerId)
    .maybeSingle();
  if (error) throw new Error(`Failed to load customer: ${error.message}`);
  if (!customer) return null;

  const { data: vehicles, error: vehiclesError } = await db
    .from('vehicles')
    .select('id, registration_number, vin, make, model')
    .eq('customer_id', customerId);
  if (vehiclesError) throw new Error(`Failed to load vehicles: ${vehiclesError.message}`);

  return {
    id: customer.id,
    name: customer.name,
    primaryMobile: customer.primary_mobile,
    alternateMobile: customer.alternate_mobile,
    status: customer.status,
    createdAt: customer.created_at,
    vehicles: (vehicles as any[]).map((v) => ({
      id: v.id,
      registrationNumber: v.registration_number,
      vin: v.vin,
      make: v.make,
      model: v.model,
    })),
  };
}

export interface CustomerInvoice {
  id: string;
  externalReference: string | null;
  dealerName: string | null;
  amount: number;
  status: string;
  occurredAt: string;
}

export async function getCustomerInvoices(customerId: string, limit = 100): Promise<CustomerInvoice[]> {
  const db = getServiceRoleClient();
  const { data, error } = await db
    .from('transactions')
    .select('id, external_reference, amount, status, occurred_at, dealers(name)')
    .eq('customer_id', customerId)
    .order('occurred_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Failed to load invoices: ${error.message}`);

  return (data as any[]).map((t) => ({
    id: t.id,
    externalReference: t.external_reference,
    dealerName: t.dealers?.name ?? null,
    amount: t.amount,
    status: t.status,
    occurredAt: t.occurred_at,
  }));
}

export async function getCustomerLoyaltyBundle(customerId: string) {
  const db = getServiceRoleClient();
  const config = await loadConfigStore(db);

  const [pointsSummary, tierSnapshot, expiringLots, ledgerHistory, invoices] = await Promise.all([
    getPointsSummary(customerId),
    getCustomerTierSnapshot(db, customerId, config),
    getExpiringSoonLots(customerId, 60),
    getPointsHistory(customerId),
    getCustomerInvoices(customerId),
  ]);

  return { pointsSummary, tierSnapshot, expiringLots, ledgerHistory, invoices };
}
