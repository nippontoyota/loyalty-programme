# Setup

For what you're setting up and why, see [`ARCHITECTURE.md`](./ARCHITECTURE.md).
This covers local development only — nothing here has been deployed to
a hosting platform yet (see §7).

## 1. Prerequisites

- Node.js 18.18+ (developed against Node 26)
- A Supabase project (free tier is fine) — [supabase.com](https://supabase.com)

## 2. Install

```bash
npm install
```

This is an npm workspace (root package + `web/`) — one install at the
root gets both.

## 3. Create the Supabase project and apply migrations

1. Create a project at [supabase.com](https://supabase.com/dashboard).
2. Get three values from **Project Settings → API**: the Project URL,
   the `anon` public key, and the `service_role` secret key (click
   "Reveal" — treat it like a root password).
3. Apply the schema. All migrations live in `supabase/migrations/`,
   numbered in the order they must run. Two ways:
   - **CLI (recommended)** — needs the database password (Project
     Settings → Database → "Reset database password" if you don't have
     it):
     ```bash
     npx supabase db push --db-url "postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres"
     ```
   - **Manual** — Dashboard → SQL Editor, paste and run each file in
     `supabase/migrations/` in numeric order (0001 → 0010).

   Either way, migration `0010_service_role_grants.sql` matters — without
   it every query will fail with "permission denied for table ..." (see
   `ARCHITECTURE.md` §11 for why).

## 4. Environment variables

Two separate env files — copy the `.example` versions and fill in the
three values from step 3.

**Root `.env`** (copy from [`.env.example`](../.env.example)):
```
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OTP_PROVIDER=console
```

**`web/.env.local`** (copy from [`web/.env.local.example`](../web/.env.local.example)):
```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
OTP_PROVIDER=console
```

`NEXT_PUBLIC_*` and non-prefixed values are the same underlying
credentials — Next.js only exposes `NEXT_PUBLIC_*` ones to the browser,
so both naming conventions are needed. `SUPABASE_ANON_KEY` (no prefix)
is required server-side too — `issueSessionForAccount` signs in through
the anon client deliberately, not the service role.

Next.js only reads `.env.local` at process startup — restart `next dev`
after changing it.

## 5. Bootstrap an admin account

There's no admin self-signup by design (see `ARCHITECTURE.md` §4):

```bash
npm run create-admin -- --email admin@nippontoyota.com --password "SomeStrongPassword123" --name "Your Name" --role SUPER_ADMIN
```

Role must be one of `SUPER_ADMIN`, `LOYALTY_ADMIN`, `VIEW_ONLY`.
Password must be at least 12 characters.

## 6. Run it

```bash
cd web
npm run dev
```

Open `http://localhost:3000`:
- `/login` — customer portal. "Create account" (name + mobile +
  password) or "Log in" (mobile + password) — see `docs/ARCHITECTURE.md`
  §8 for why this is password-based rather than OTP.
- `/admin/login` — admin portal, using the account from step 5.

## 7. Tests

```bash
npm test              # root: vitest, backend domain logic (132 tests)
npx tsc --noEmit       # root: type-check
cd web && npx tsc --noEmit   # web: type-check
```

There is no automated test suite for `web/`'s Server Actions/pages —
coverage there is manual browser verification only.

## 8. Running a TopServ sync

Two equivalent paths (see `ARCHITECTURE.md` §5.2):

- **CLI**, for a local folder of exported files:
  ```bash
  npm run sync-topserv-day -- --input "./drops/2026-08-14/CO01B" --dealer GR034 --branch CO01B
  ```
- **Admin browser upload** — `/admin/integration/upload`, once logged
  in as an admin. Upload that branch's daily export files directly, no
  server/CLI access needed.

Either path requires a `dealers` row for the branch code to already
exist (there's no admin UI for this yet — insert directly via the
Supabase SQL Editor or a one-off script until that's built).

## 9. Deployment

Not yet done anywhere. Before deploying to a real host:

- Choose a hosting platform for `web/` (any Next.js-compatible host).
  The root package's scripts (`create-admin`, `sync-topserv-day`) need
  to run somewhere with the service role key available — decide whether
  that's the same host, a separate worker, or CI.
- Replace `OTP_PROVIDER=console` with a real SMS provider before any
  real customer relies on OTP login.
- Write RLS policies before this holds real customer data at any real
  scale (see `ARCHITECTURE.md` §11 and `BUSINESS_RULES.md`).
- Decide on the real TopServ integration/scheduling mechanism (see
  `BUSINESS_RULES.md`) so sync stops being a manual, per-branch action.
- Address the known concurrency bugs in point-lot allocation
  (`ARCHITECTURE.md` §12) before high transaction volume makes them
  likely to actually trigger.
