'use server';

// Admin auth uses real email+password via Supabase Auth directly —
// unlike the customer portal's OTP flow, admins are provisioned ahead
// of time (scripts/create-admin.ts), never self-signup.

import { redirect } from 'next/navigation';
import { getCurrentAdminContext } from '../../lib/data/current-admin';
import { createClient as createServerSupabaseClient } from '../../lib/supabase/server';

export interface AdminLoginState {
  status: 'idle' | 'error';
  message?: string;
  email?: string;
}

export async function adminLoginAction(_prev: AdminLoginState, formData: FormData): Promise<AdminLoginState> {
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !password) {
    return { status: 'error', message: 'Enter your email and password.', email };
  }

  const supabase = await createServerSupabaseClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) {
    return { status: 'error', message: 'Incorrect email or password.', email };
  }

  const admin = await getCurrentAdminContext();
  if (!admin) {
    await supabase.auth.signOut();
    return { status: 'error', message: 'This account is not an active admin account.', email };
  }

  redirect('/admin');
}

export async function adminLogoutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  await supabase.auth.signOut();
  redirect('/admin/login');
}
