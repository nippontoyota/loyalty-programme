// Next.js 16 renamed `middleware.ts` to `proxy.ts` (same mechanism,
// same execution point — before rendering). This is what actually keeps
// the Supabase session cookie refreshed on every request (Server
// Components can't write cookies during render — see
// lib/supabase/server.ts) and gates the customer dashboard behind auth.

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Coarse gate only: "is there a session at all". Which admin_users/
// customer_accounts row that session maps to, and whether it's allowed
// to be here (role, active status), is re-checked in application code
// on every admin/dashboard page — migration 0007 is explicit that this
// proxy check must never be treated as defense-in-depth by itself,
// since there's no RLS yet (issue #13, still unresolved).
//
// Deliberately does NOT redirect an already-authenticated visitor away
// from a login page here — "authenticated" only means "some Supabase
// Auth user", which could be a customer session hitting /admin/login or
// vice versa (two different principal types share one auth.users
// table). Redirecting on that alone caused a real loop: customer
// session -> /admin/login bounced to /admin (proxy's coarse check
// passes, any user is "logged in") -> the admin layout's real
// admin_users lookup finds none -> bounces back to /admin/login ->
// repeat. Each login page does its own precise redirect-if-already-that-
// principal check instead (see admin/login/page.tsx, login/page.tsx).
const AUTH_PAGE_PATHS = ['/login', '/admin/login'];
const PROTECTED_PREFIXES = [
  { prefix: '/dashboard', loginPath: '/login' },
  { prefix: '/admin', loginPath: '/admin/login' },
];

export async function proxy(request: NextRequest) {
  // Propagated to the admin layout via headers() so it can enforce
  // narrow-role (SALES_COUNTER/UTRUST/INSURANCE) page restriction
  // server-side — Server Component layouts have no direct pathname
  // access otherwise. This is the standard Next.js pattern for it.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-pathname', request.nextUrl.pathname);

  let response = NextResponse.next({ request: { headers: requestHeaders } });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request: { headers: requestHeaders } });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  const isAuthPage = AUTH_PAGE_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Longest-prefix match so '/admin/login' isn't caught by '/admin'.
  const protectedMatch = [...PROTECTED_PREFIXES]
    .sort((a, b) => b.prefix.length - a.prefix.length)
    .find((p) => pathname.startsWith(p.prefix));

  if (!isAuthPage && protectedMatch && !user) {
    const url = request.nextUrl.clone();
    url.pathname = protectedMatch.loginPath;
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
