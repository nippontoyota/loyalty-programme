'use server';

// Server Actions for the customer auth flow. Password-based (see
// src/lib/auth/password.ts for why) — calls into the backend domain
// logic under ../../../src/lib directly (service role — see that
// module's own comments on why that's safe here).

import { redirect } from 'next/navigation';
import { loginWithPassword, registerWithPassword } from '../../../src/lib/auth';
import { getServiceRoleClient } from '../../../src/lib/db';
import { createClient as createServerSupabaseClient } from '../lib/supabase/server';

export interface SignupState {
  status: 'idle' | 'error' | 'pending_review';
  message?: string;
  name?: string;
  mobile?: string;
}

async function establishSession(accessToken: string, refreshToken: string): Promise<string | null> {
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  return error ? error.message : null;
}

export async function customerSignupAction(_prev: SignupState, formData: FormData): Promise<SignupState> {
  const name = String(formData.get('name') ?? '').trim();
  const mobile = String(formData.get('mobile') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  const confirmPassword = String(formData.get('confirmPassword') ?? '');

  if (!name) return { status: 'error', message: 'Enter your full name.', mobile };
  if (!/^[0-9+\s-]{7,15}$/.test(mobile)) return { status: 'error', message: 'Enter a valid mobile number.', name };
  if (password !== confirmPassword) return { status: 'error', message: 'Passwords do not match.', name, mobile };

  let matchOutcome: 'matched' | 'no_match' | 'ambiguous';

  try {
    const db = getServiceRoleClient();
    const result = await registerWithPassword(db, { enteredName: name, enteredMobile: mobile, password });

    if (result.kind === 'already_registered') {
      return { status: 'error', message: 'This mobile number is already registered — please log in instead.', name, mobile };
    }
    if (result.kind === 'invalid_password') {
      return { status: 'error', message: result.reason, name, mobile };
    }

    const sessionError = await establishSession(result.accessToken, result.refreshToken);
    if (sessionError) {
      return { status: 'error', message: 'Account created, but could not start your session. Please log in.', name, mobile };
    }
    matchOutcome = result.matchOutcome;
  } catch (err) {
    console.error('customerSignupAction failed:', err);
    return { status: 'error', message: 'Something went wrong. Please try again.', name, mobile };
  }

  // Ambiguous auto-matching means the account is queued in
  // customer_match_reviews with no customer_id yet (see
  // customer-matching/service.ts) — surface that immediately here
  // rather than letting the customer discover it only after landing on
  // a dashboard that has no points to show them yet. A clean auto-link
  // or a genuinely new customer both get the normal, silent redirect.
  if (matchOutcome === 'ambiguous') {
    return {
      status: 'pending_review',
      message:
        "Your account is created and you're signed in — we just couldn't automatically match you to your service records yet. An administrator is reviewing this now, which usually takes less than a business day. Your points and history will appear once that's done.",
    };
  }

  redirect('/dashboard');
}

export interface LoginState {
  status: 'idle' | 'error';
  message?: string;
  mobile?: string;
}

export async function customerLoginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const mobile = String(formData.get('mobile') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!mobile || !password) return { status: 'error', message: 'Enter your mobile number and password.', mobile };

  try {
    const db = getServiceRoleClient();
    const result = await loginWithPassword(db, mobile, password);

    if (result.kind === 'invalid_credentials') {
      return { status: 'error', message: 'Incorrect mobile number or password.', mobile };
    }

    const sessionError = await establishSession(result.accessToken, result.refreshToken);
    if (sessionError) {
      return { status: 'error', message: 'Signed in, but could not start your session. Please try again.', mobile };
    }
  } catch (err) {
    console.error('customerLoginAction failed:', err);
    return { status: 'error', message: 'Something went wrong. Please try again.', mobile };
  }

  redirect('/dashboard');
}

export async function logoutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect('/login');
}
