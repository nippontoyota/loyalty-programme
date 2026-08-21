// Resolves a normalized TopServ Financial Report record to an internal
// `customers.id`. Unlike customer-portal signup matching (mobile-first,
// see src/lib/customer-matching/), this shape carries no mobile number —
// only a dealer-scoped "Cust Code" and vehicle VIN/registration number.
// See migration 0004 for why. Resolution order:
//
//   1. Cached link: customers.(topserv_dealer_code, topserv_customer_code)
//      from a prior successful resolution.
//   2. Vehicle match: vehicles.vin, falling back to
//      vehicles.registration_number — both unique. On a hit, the link
//      is cached onto the customer for next time, but only if the
//      customer has no conflicting cached code already (a conflict is
//      routed to unmatched, not silently overwritten).
//   3. No match on either -> unmatched. Never falls back to Cust Name
//      alone, per brief section 3.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { NormalizedTopServRecord } from './types';

export type ResolveCustomerResult =
  | { kind: 'resolved'; customerId: string; vehicleId: string | null }
  | { kind: 'unmatched'; reason: string };

export async function resolveCustomerForRecord(
  db: SupabaseClient,
  record: NormalizedTopServRecord
): Promise<ResolveCustomerResult> {
  const dealerCode = record.dealerCode;
  const custCode = record.customerId;

  if (dealerCode && custCode) {
    const { data: cached, error } = await db
      .from('customers')
      .select('id')
      .eq('topserv_dealer_code', dealerCode)
      .eq('topserv_customer_code', custCode)
      .maybeSingle();
    if (error) throw new Error(`Cached TopServ link lookup failed: ${error.message}`);
    if (cached) {
      const vehicleId = await resolveVehicle(db, cached.id, record);
      return { kind: 'resolved', customerId: cached.id, vehicleId };
    }
  }

  const vin = record.vehicleVin?.trim() || null;
  const regNo = record.vehicleRegNo?.trim() || null;

  if (!vin && !regNo) {
    return {
      kind: 'unmatched',
      reason: 'No cached TopServ customer link and no vehicle VIN/registration number on the record to match against.',
    };
  }

  let vehicleRow: { id: string; customer_id: string } | null = null;

  if (vin) {
    const { data, error } = await db.from('vehicles').select('id, customer_id').eq('vin', vin).maybeSingle();
    if (error) throw new Error(`Vehicle VIN lookup failed: ${error.message}`);
    vehicleRow = data;
  }
  if (!vehicleRow && regNo) {
    const { data, error } = await db
      .from('vehicles')
      .select('id, customer_id')
      .eq('registration_number', regNo)
      .maybeSingle();
    if (error) throw new Error(`Vehicle registration lookup failed: ${error.message}`);
    vehicleRow = data;
  }

  if (!vehicleRow) {
    return {
      kind: 'unmatched',
      reason: `No vehicle on file matches VIN '${vin ?? '(none)'}' or registration '${regNo ?? '(none)'}'.`,
    };
  }

  if (dealerCode && custCode) {
    const { data: existingLink, error: linkCheckError } = await db
      .from('customers')
      .select('topserv_customer_code')
      .eq('id', vehicleRow.customer_id)
      .maybeSingle();
    if (linkCheckError) throw new Error(`Customer link check failed: ${linkCheckError.message}`);

    if (existingLink && existingLink.topserv_customer_code && existingLink.topserv_customer_code !== custCode) {
      return {
        kind: 'unmatched',
        reason:
          `Vehicle matches customer ${vehicleRow.customer_id}, but that customer is already linked to a ` +
          `different TopServ Cust Code ('${existingLink.topserv_customer_code}' vs this record's '${custCode}') — ` +
          `needs manual review rather than an overwrite.`,
      };
    }

    if (!existingLink?.topserv_customer_code) {
      const { error: updateError } = await db
        .from('customers')
        .update({ topserv_customer_code: custCode, topserv_dealer_code: dealerCode })
        .eq('id', vehicleRow.customer_id);
      if (updateError) throw new Error(`Failed to cache TopServ customer link: ${updateError.message}`);
    }
  }

  return { kind: 'resolved', customerId: vehicleRow.customer_id, vehicleId: vehicleRow.id };
}

async function resolveVehicle(
  db: SupabaseClient,
  customerId: string,
  record: NormalizedTopServRecord
): Promise<string | null> {
  const vin = record.vehicleVin?.trim() || null;
  const regNo = record.vehicleRegNo?.trim() || null;
  if (!vin && !regNo) return null;

  const query = vin ? db.from('vehicles').select('id').eq('vin', vin) : db.from('vehicles').select('id').eq('registration_number', regNo!);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`Vehicle lookup failed: ${error.message}`);
  return data?.id ?? null;
}
