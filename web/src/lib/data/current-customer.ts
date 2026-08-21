// The ONLY place a page/action may resolve "which customer is this
// request for". customerId always comes from the verified Supabase
// session (auth.getUser() round-trips to the Auth server, unlike
// getSession()) — never from a client-supplied id, per brief section 43
// ("Validate ownership on every customer-facing request").
//
// RLS policies don't exist yet (migration 0007's note on issue #13), so
// reads below use the service role client. That's safe ONLY because
// every read here is scoped by a customerId/customerAccountId derived
// from the verified session in this same function — never pass a
// caller-supplied id into these queries instead.

import { getServiceRoleClient } from '../../../../src/lib/db';
import { createClient as createServerSupabaseClient } from '../supabase/server';

export interface CurrentCustomerContext {
  customerAccountId: string;
  /** null when the account exists but hasn't resolved to a customer yet
   * (ambiguous match still pending admin review — see customer_match_reviews). */
  customerId: string | null;
  matchStatus: 'pending' | 'matched' | 'new_customer' | 'pending_review';
  enteredName: string;
}

export async function getCurrentCustomerContext(): Promise<CurrentCustomerContext | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const db = getServiceRoleClient();
  const { data: account, error } = await db
    .from('customer_accounts')
    .select('id, customer_id, match_status, entered_name')
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (error) throw new Error(`Failed to load customer_account for authenticated user: ${error.message}`);
  // No matching row is expected, not an error — e.g. an admin session
  // (a different auth.users identity entirely) hitting a customer page.
  if (!account) return null;

  return {
    customerAccountId: account.id,
    customerId: account.customer_id,
    matchStatus: account.match_status,
    enteredName: account.entered_name,
  };
}
