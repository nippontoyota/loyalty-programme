// Password-based customer auth. Replaces the OTP flow as the active
// mechanism (see otp.ts/session.ts, kept intact but unused — real SMS
// delivery in India needs DLT template registration, a real hurdle,
// and this sidesteps it entirely; revisit if that changes).
//
// Same customer identity model as the OTP flow: a synthetic per-account
// email backs a real Supabase Auth user, so RLS/session machinery stays
// genuine. The difference is the customer chooses and remembers their
// own password instead of a server-rotated one — issueSessionForAccount
// (session.ts) is NOT reused here because it rotates the password on
// every call, which would invalidate what the customer just set.

import type { SupabaseClient } from '@supabase/supabase-js';
import { getAnonClient } from '../db/client';
import { normalizeMobile, registerAndMatch, type SignupInput } from '../customer-matching';

const MIN_PASSWORD_LENGTH = 8;

export type SignupResult =
  | { kind: 'success'; accessToken: string; refreshToken: string; matchOutcome: 'matched' | 'no_match' | 'ambiguous' }
  | { kind: 'already_registered' }
  | { kind: 'invalid_password'; reason: string };

export type LoginResult =
  | { kind: 'success'; accessToken: string; refreshToken: string }
  | { kind: 'invalid_credentials' };

function syntheticEmailFor(customerAccountId: string): string {
  return `${customerAccountId}@customer.nippontoyota.internal`;
}

export async function registerWithPassword(
  serviceRoleDb: SupabaseClient,
  input: SignupInput & { password: string }
): Promise<SignupResult> {
  if (input.password.length < MIN_PASSWORD_LENGTH) {
    return { kind: 'invalid_password', reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }

  const normalizedMobile = normalizeMobile(input.enteredMobile);
  const { data: existing, error } = await serviceRoleDb
    .from('customer_accounts')
    .select('id')
    .eq('entered_mobile_normalized', normalizedMobile)
    .maybeSingle();
  if (error) throw new Error(`Failed to check for existing account: ${error.message}`);
  if (existing) return { kind: 'already_registered' };

  // registerAndMatch (customer-matching/service.ts) handles matching
  // this signup to an existing Nippon customer record, or creating a
  // new one — same logic the OTP flow used, untouched.
  const { customerAccountId, outcome } = await registerAndMatch(serviceRoleDb, input);

  const email = syntheticEmailFor(customerAccountId);
  const { data: created, error: createError } = await serviceRoleDb.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true,
    user_metadata: { customer_account_id: customerAccountId },
  });
  if (createError || !created.user) {
    throw new Error(`Failed to create auth user for customer_account ${customerAccountId}: ${createError?.message}`);
  }

  const { error: linkError } = await serviceRoleDb
    .from('customer_accounts')
    .update({ auth_user_id: created.user.id })
    .eq('id', customerAccountId);
  if (linkError) throw new Error(`Failed to link auth user to customer_account: ${linkError.message}`);

  const anon = getAnonClient();
  const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({ email, password: input.password });
  if (signInError || !signIn.session) {
    throw new Error(`Failed to sign in newly-registered customer: ${signInError?.message}`);
  }

  return {
    kind: 'success',
    accessToken: signIn.session.access_token,
    refreshToken: signIn.session.refresh_token,
    matchOutcome: outcome.kind,
  };
}

export async function loginWithPassword(
  serviceRoleDb: SupabaseClient,
  mobile: string,
  password: string
): Promise<LoginResult> {
  const normalizedMobile = normalizeMobile(mobile);
  const { data: account, error } = await serviceRoleDb
    .from('customer_accounts')
    .select('id')
    .eq('entered_mobile_normalized', normalizedMobile)
    .maybeSingle();
  if (error) throw new Error(`Failed to look up account: ${error.message}`);

  // Deliberately uniform outcome whether the mobile isn't registered or
  // the password is wrong — matches the admin login's anti-enumeration
  // behavior (brief section 4), and the OTP flow's same principle.
  if (!account) return { kind: 'invalid_credentials' };

  const email = syntheticEmailFor(account.id);
  const anon = getAnonClient();
  const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({ email, password });
  if (signInError || !signIn.session) return { kind: 'invalid_credentials' };

  return { kind: 'success', accessToken: signIn.session.access_token, refreshToken: signIn.session.refresh_token };
}
