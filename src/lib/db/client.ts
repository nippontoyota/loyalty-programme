// Server-side Supabase client factory. Uses the service role key — this
// is for backend scripts/jobs (TopServ sync, admin API) that must bypass
// RLS by design, never for anything reachable from the customer portal.
// The customer/admin web apps (Phase 3/4) get their own browser-safe
// client using the anon key + user session, not this one.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedServiceRole: SupabaseClient | null = null;
let cachedAnon: SupabaseClient | null = null;

export function getServiceRoleClient(): SupabaseClient {
  if (cachedServiceRole) return cachedServiceRole;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example). ' +
        'Never hard-code these — the service role key bypasses RLS entirely.'
    );
  }

  cachedServiceRole = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedServiceRole;
}

/** Anon-key client for operations that must go through normal Supabase
 * Auth token issuance (e.g. signInWithPassword in src/lib/auth/session.ts)
 * rather than the service role's admin API. */
export function getAnonClient(): SupabaseClient {
  if (cachedAnon) return cachedAnon;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY must be set (see .env.example).');
  }

  cachedAnon = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedAnon;
}
