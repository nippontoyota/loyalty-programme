// DB-aware orchestration around the pure matchCustomer() decision:
// queries `customers` for mobile-number candidates, persists the
// resulting `customer_accounts` row, and — for the 'ambiguous' outcome
// — a `customer_match_reviews` row. Never assigns points itself; that
// only happens once a customer_account has a resolved customer_id
// (either from here or from admin review resolution).

import type { SupabaseClient } from '@supabase/supabase-js';
import { matchCustomer, normalizeMobile } from './match';
import type { CustomerCandidate, MatchOutcome, SignupInput } from './types';

export interface RegisterResult {
  customerAccountId: string;
  outcome: MatchOutcome;
}

export async function findCandidatesByMobile(
  db: SupabaseClient,
  mobile: string
): Promise<CustomerCandidate[]> {
  const normalized = normalizeMobile(mobile);

  const { data, error } = await db
    .from('customers')
    .select('id, name, primary_mobile, alternate_mobile, whatsapp_mobile')
    .or(
      `primary_mobile_normalized.eq.${normalized},` +
        `alternate_mobile_normalized.eq.${normalized},` +
        `whatsapp_mobile_normalized.eq.${normalized}`
    );

  if (error) {
    throw new Error(`Customer mobile lookup failed: ${error.message}`);
  }

  return (data as any[]).map((r) => ({
    id: r.id,
    name: r.name,
    primaryMobile: r.primary_mobile,
    alternateMobile: r.alternate_mobile,
    whatsappMobile: r.whatsapp_mobile,
  }));
}

/**
 * Runs the full signup-matching flow and persists the result. Does not
 * create the Supabase Auth identity — that happens after OTP
 * verification (Phase 3) and links via customer_accounts.auth_user_id.
 */
export async function registerAndMatch(db: SupabaseClient, input: SignupInput): Promise<RegisterResult> {
  const candidates = await findCandidatesByMobile(db, input.enteredMobile);
  const outcome = matchCustomer(input, candidates);

  if (outcome.kind === 'matched') {
    const { data, error } = await db
      .from('customer_accounts')
      .insert({
        entered_name: input.enteredName,
        entered_mobile: input.enteredMobile,
        customer_id: outcome.customerId,
        match_status: 'matched',
        match_confidence: outcome.confidence,
        matched_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (error) throw new Error(`Failed to create customer_account (matched): ${error.message}`);
    return { customerAccountId: data.id, outcome };
  }

  if (outcome.kind === 'no_match') {
    // Genuinely new customer — safe to auto-create, since there's no
    // existing history to misattribute. New customers.primary_mobile
    // is stored as entered; do not guess a Nippon customer ID.
    const { data: newCustomer, error: customerError } = await db
      .from('customers')
      .insert({ name: input.enteredName, primary_mobile: input.enteredMobile })
      .select('id')
      .single();
    if (customerError) throw new Error(`Failed to create new customer: ${customerError.message}`);

    const { data, error } = await db
      .from('customer_accounts')
      .insert({
        entered_name: input.enteredName,
        entered_mobile: input.enteredMobile,
        customer_id: newCustomer.id,
        match_status: 'new_customer',
        matched_at: new Date().toISOString(),
      })
      .select('id')
      .single();
    if (error) throw new Error(`Failed to create customer_account (new_customer): ${error.message}`);
    return { customerAccountId: data.id, outcome };
  }

  // ambiguous — never auto-link. Customer account is created unmatched
  // (customer_id stays null) so the person can still complete OTP
  // signup and log in; their dashboard shows a "pending verification"
  // state (Phase 3 UI) until an admin resolves the review.
  const { data: account, error: accountError } = await db
    .from('customer_accounts')
    .insert({
      entered_name: input.enteredName,
      entered_mobile: input.enteredMobile,
      match_status: 'pending_review',
    })
    .select('id')
    .single();
  if (accountError) throw new Error(`Failed to create customer_account (pending_review): ${accountError.message}`);

  const { error: reviewError } = await db.from('customer_match_reviews').insert({
    customer_account_id: account.id,
    candidate_customer_ids: outcome.candidateCustomerIds,
    reason: outcome.reason,
  });
  if (reviewError) throw new Error(`Failed to create customer_match_reviews row: ${reviewError.message}`);

  return { customerAccountId: account.id, outcome };
}
