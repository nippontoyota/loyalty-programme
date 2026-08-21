// Browser-side Supabase client — anon key only, RLS-scoped. Never use
// this for anything requiring elevated privilege; that's the service
// role client in ../../../../src/lib/db (server-only).

import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
