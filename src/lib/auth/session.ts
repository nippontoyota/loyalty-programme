// Mints a real Supabase Auth session after our own OTP verification
// succeeds (src/lib/auth/otp.ts). Supabase Auth stays the actual
// session/RLS identity provider — only OTP *delivery* is custom (see
// src/lib/notifications/) — because RLS policies (not yet written, see
// migration 0007's note on issue #13) will eventually need a real
// auth.uid() to key off.
//
// Customers never see or choose a password: each customer_account gets
// a synthetic email (`{account-id}@customer.nippontoyota.internal`,
// never a real address) and a random password that's rotated — not
// reused — on every login, generated and consumed server-side within
// this one function and never persisted or logged.

import type { SupabaseClient } from '@supabase/supabase-js';
import { randomBytes } from 'crypto';
import { getAnonClient } from '../db/client';

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

function syntheticEmailFor(customerAccountId: string): string {
  return `${customerAccountId}@customer.nippontoyota.internal`;
}

export async function issueSessionForAccount(
  serviceRoleDb: SupabaseClient,
  customerAccountId: string
): Promise<SessionTokens> {
  const { data: account, error: accountError } = await serviceRoleDb
    .from('customer_accounts')
    .select('auth_user_id')
    .eq('id', customerAccountId)
    .single();
  if (accountError) throw new Error(`Failed to load customer_account for session issuance: ${accountError.message}`);

  const password = randomBytes(24).toString('base64url');
  const email = syntheticEmailFor(customerAccountId);

  let authUserId = account.auth_user_id as string | null;

  if (!authUserId) {
    const { data: created, error: createError } = await serviceRoleDb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { customer_account_id: customerAccountId },
    });
    if (createError || !created.user) {
      throw new Error(`Failed to create auth user for customer_account ${customerAccountId}: ${createError?.message}`);
    }
    authUserId = created.user.id;

    const { error: linkError } = await serviceRoleDb
      .from('customer_accounts')
      .update({ auth_user_id: authUserId })
      .eq('id', customerAccountId);
    if (linkError) throw new Error(`Failed to link auth user to customer_account: ${linkError.message}`);
  } else {
    const { error: updateError } = await serviceRoleDb.auth.admin.updateUserById(authUserId, { password });
    if (updateError) throw new Error(`Failed to rotate password for auth user ${authUserId}: ${updateError.message}`);
  }

  const anon = getAnonClient();
  const { data: signIn, error: signInError } = await anon.auth.signInWithPassword({ email, password });
  if (signInError || !signIn.session) {
    throw new Error(`Failed to sign in as newly-verified customer: ${signInError?.message}`);
  }

  return {
    accessToken: signIn.session.access_token,
    refreshToken: signIn.session.refresh_token,
    expiresAt: signIn.session.expires_at ?? Math.floor(Date.now() / 1000) + 3600,
  };
}
