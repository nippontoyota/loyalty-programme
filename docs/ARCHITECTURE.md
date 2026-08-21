# Architecture — Nippon Toyota Loyalty Program

This is the technical reference for how the system is built. For which
business rules are confirmed vs. still open, see
[`BUSINESS_RULES.md`](./BUSINESS_RULES.md). For running it locally, see
[`SETUP.md`](./SETUP.md).

## 1. System overview

The repository is an npm workspace with two packages:

- **Root package** (`src/lib/`) — the backend domain logic: TopServ
  export parsing, customer matching, the loyalty calculation/ledger/tier
  engine, auth/OTP, notifications, and audit logging. Plain TypeScript,
  compiled with `tsc`, tested with `vitest`. No HTTP server of its own.
- **`web/`** — a Next.js 16 (App Router) application that imports the
  root package's modules directly (server-side only — Server Components
  and Server Actions) rather than calling out to a separate API. It
  serves both the customer portal (`/`, `/login`, `/dashboard/*`) and
  the admin portal (`/admin/*`).

Persistence is a single Supabase (Postgres) project. There is no
separate backend server process — `web/`'s Server Actions and Server
Components *are* the backend, running in the Next.js Node.js runtime.

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│  web/ (Next.js App Router)  │        │  Supabase (Postgres + Auth)   │
│  ├─ customer portal         │◄──────►│  ├─ public schema (loyalty)   │
│  ├─ admin portal            │        │  └─ auth.users (sessions)     │
│  └─ Server Actions/Components│       └──────────────────────────────┘
└──────────────┬───────────────┘
               │ imports directly (no HTTP hop)
               ▼
┌─────────────────────────────┐
│  src/lib/ (root package)    │
│  ├─ topserv/   (parsing +   │
│  │   sync pipeline)         │
│  ├─ loyalty/   (calc, tier, │
│  │   lots, reversal, adjust)│
│  ├─ customer-matching/      │
│  ├─ auth/ (OTP, sessions)   │
│  ├─ config/  (system_config)│
│  ├─ audit/                  │
│  └─ db/  (Supabase clients) │
└──────────────────────────────┘
```

Why this shape: the original repo (before this build) already
established `src/lib/loyalty` and `src/lib/topserv` as a persistence-
adjacent-but-independent domain layer, deliberately kept free of any
web framework. Extending that instead of introducing a separate API
service means the calculation/matching/ledger logic stays framework-
agnostic and directly unit-testable (132 tests, no DB required for the
pure functions), while the web app is a thin, replaceable presentation
layer on top.

## 2. Database architecture

All schema lives in `supabase/migrations/*.sql`, applied in numeric
order via `supabase db push`. Each migration's header comment explains
*why* it exists and what it deliberately excludes — treat those
comments as part of this document, not incidental.

| Migration | Adds |
|---|---|
| `0001_init_core_schema` | `dealers`, `customers`, `vehicles`, `loyalty_rules`, `transactions`, `points_ledger`, `customer_balances` view |
| `0002_system_configuration` | `system_configuration` — typed, confirmed/TBD-flagged config store |
| `0003_customer_matching` | `customer_accounts`, `customer_match_reviews`, normalized mobile columns on `customers` |
| `0004_topserv_transaction_bridge` | `customers.topserv_customer_code`/`topserv_dealer_code`, `vehicles.vin`, `topserv_unmatched_transactions`, `integration_logs` |
| `0005_loyalty_tiers` | `loyalty_tiers`, `loyalty_tier_benefits` |
| `0006_points_lots` | `points_lots`, `customer_points_summary` view |
| `0007_audit_and_admin_roles` | `admin_users`, `audit_logs` |
| `0008_otp_offers_rewards` | `otp_codes`, `offers`, `rewards`, unique index on `customer_accounts.entered_mobile_normalized` |
| `0009_ledger_breakdown_metadata` | `points_ledger.metadata` (base points/multiplier breakdown for display) |
| `0010_service_role_grants` | Explicit `service_role` GRANTs — see §11 |
| `0011_tier_threshold_proration` | `customer_tier_threshold_overrides`; confirmed `LOYALTY_TIER_PERIOD = calendar_year` — **superseded by `0014`, table since dropped** |
| `0012_atomic_lot_consumption_and_retry` | `consume_points_lot`/`expire_points_lot` functions; `transactions.points_processed_at` — see §12 |
| `0013_redemption_categories_and_staff_awards` | `SALES_COUNTER`/`UTRUST`/`INSURANCE` admin roles; 6 flat `loyalty_rules`; `staff_awarded_events`; 8 `rewards` rows repurposed as redemption categories — see §14 |
| `0014_rolling_12_months_tier_period` | Reverses `0011` — business decided against calendar-year, confirmed `LOYALTY_TIER_PERIOD = rolling_12_months` instead; drops `customer_tier_threshold_overrides` (no longer needed — see §7) |
| `0015_branch_operator_role` | `BRANCH_OPERATOR` admin role; `TOPSERV_DEALER_CODE` config value; confirms the daily-manual-upload TopServ mechanism as permanent — see §15 |

Key design decisions:

- **The points ledger is append-only and authoritative.** `points_ledger`
  rows are never updated or deleted. A customer's balance is a *derived*
  sum (`customer_balances`, `customer_points_summary` views), never a
  column that gets directly decremented. Every point movement — earning,
  adjustment, reversal, (eventually) redemption, (eventually) expiry —
  is its own row with a `movement_type`.
- **Point expiry is lot-level, not global.** Every `earning` ledger entry
  gets exactly one `points_lots` row with its own `issued_at`/`expires_at`
  (see §6). Redemption/expiry consumption allocates against specific
  lots (FIFO by expiry date), not against an undifferentiated balance.
- **Idempotency is a database constraint, not application discipline.**
  `transactions` has a unique index on `(source_system, external_reference)`.
  The same TopServ invoice sent twice cannot produce two transaction
  rows, structurally — see §5.
- **Commercial rules are rows, not constants.** `loyalty_rules` (point
  earn rate) and `loyalty_tiers` (thresholds/multipliers) are data, so
  changing ₹100→1pt or a tier threshold is an `UPDATE`, not a deploy.
  `system_configuration` covers everything else that shouldn't be a
  hard-coded constant (see §10).
- **No RLS policies exist yet.** This is a known, explicitly-flagged
  gap — see §11.

## 3. Customer flow

Password-based (see §8 for why this replaced the original OTP design).
`/login` is a single page with a Log in / Create account toggle:

```
Create account: name + mobile + password + confirm
  → registerAndMatch() (src/lib/customer-matching/) resolves this signup
    against existing Nippon customer records:
      - exact single mobile match + name similarity ≥ threshold → auto-link
      - zero matches → auto-create new customer (no history to misattribute)
      - ambiguous (multiple matches, or low name similarity) → queue in
        customer_match_reviews, customer_accounts.match_status = 'pending_review'
  → registerWithPassword() creates a Supabase Auth user (synthetic
    per-account email, the password the customer just chose) and signs
    them in immediately
  → redirect to /dashboard

Log in: mobile + password
  → loginWithPassword() looks up customer_accounts by normalized mobile,
    then signInWithPassword() against that account's synthetic email
  → mobile-not-found and wrong-password return the same generic
    "Incorrect mobile number or password" (anti-enumeration)
  → redirect to /dashboard
```

`/dashboard/*` pages derive `customerId` exclusively from the verified
session (`web/src/lib/data/current-customer.ts`) — never from a
client-supplied id. Pages: `/dashboard` (points + tier summary,
expiring-soon), `/dashboard/points` (full ledger history with
invoice/showroom/base-points/multiplier/expiry), `/dashboard/tier`
(all-tiers comparison), `/dashboard/offers`, `/dashboard/rewards`
(informational only — lists categories and their caps, tells the
customer to ask their Service Advisor; there is no redeem action here,
see §14), `/dashboard/profile`.

## 4. Admin flow

Admin identity is deliberately **not** self-service. `admin_users` rows
(and their Supabase Auth identity) are created only via
`scripts/create-admin.ts`, run out-of-band by whoever operates the
system. Login is real email+password through Supabase Auth directly
(no OTP) — see `web/src/app/admin/login/`.

Routes live under `web/src/app/admin/(protected)/` — a route group
specifically so the login page (a sibling `web/src/app/admin/login/`,
not nested inside `(protected)`) doesn't inherit the auth-redirect
layout and self-loop (see §12 for why that matters).

| Page | Purpose |
|---|---|
| `/admin` | Dashboard: customer counts, tier distribution, points issued/redeemed/expired/expiring, qualifying spend, recent transactions, last integration run |
| `/admin/customers` | Search by name/mobile/customer ID/vehicle reg or VIN |
| `/admin/customers/[id]` | Full profile: loyalty summary, tier, ledger, invoice history, manual point adjustment, staff-mediated redemption, invoice reversal |
| `/admin/offers`, `/admin/rewards` | CRUD, tier-scoped, audited |
| `/admin/awards/sales-counter`, `/admin/awards/utrust`, `/admin/awards/insurance` | Staff-entered flat-point bonus awards (referrals, renewals, repurchase bonuses) — see §14 |
| `/admin/configuration` | View/edit `system_configuration` rows (confirmed/TBD visible), SUPER_ADMIN only |
| `/admin/integration` | Sync run history, unmatched-invoice review/resolve queue, link to the upload page |
| `/admin/integration/upload` | Run a sync by uploading TopServ export files directly — the confirmed, permanent integration mechanism (see §5, §15) |
| `/admin/audit-logs` | Filterable, read-only |
| `/admin/users` | List admins (with their assigned branch, for `BRANCH_OPERATOR`), enable/disable (SUPER_ADMIN only; no self-signup) |

**RBAC**: `SUPER_ADMIN` / `LOYALTY_ADMIN` / `VIEW_ONLY`, matching the
brief, plus four narrow-access roles — `SALES_COUNTER` / `UTRUST` /
`INSURANCE` (migration `0013`, confined to their own awards page, see
§14) and `BRANCH_OPERATOR` (migration `0015`, confined to
`/admin/integration/upload` for exactly one branch, see §15).
Enforcement is entirely in application code (`requireAdminRole()` in
`web/src/lib/data/current-admin.ts`), called at the top of every
mutating Server Action — not just gated by page-level UI, since Server
Actions are directly reachable over POST regardless of what the page
renders. There is no RLS backstop (§11). Page confinement for every
narrow role lives in one place, `NARROW_ROLE_PAGES`
(`web/src/lib/data/narrow-admin-roles.ts`), read by both
`admin/(protected)/layout.tsx` (the actual enforcement) and
`admin-nav.tsx` (matching sidebar behavior).

## 5. TopServ integration

### 5.1 The four export shapes

TopServ produces four distinct file shapes per branch per day, detected
by header signature (not filename — filenames drift across 12+
branches):

| Shape | Grain | Wired to the ledger? |
|---|---|---|
| `ssrv246_financial_report` | 1 row per invoice | **Yes** — the only shape used for point calculation |
| `cost_and_sale_report` | Invoice, with duplicate rows per Part Supply Doc | No — parsed, not persisted to `transactions` |
| `ser_info_report` (BP/GS variants) | Job/line-item level | No |
| `amc_report` | 1 row per AMC contract | No |

Only the Financial Report shape is used to generate `transactions`
rows and points. This was a deliberate, confirmed choice (see
`BUSINESS_RULES.md`) — the other shapes disagree with Financial Report
on what "eligible amount" even means for the same invoice, so wiring
more than one in would risk double-counting or using the wrong figure.

### 5.2 Pipeline

```
Export files (CSV/XLSX/XLS)
  → classifyTopServFile()      identifies shape by header, refuses to guess
  → parseFinancialReport()      → NormalizedTopServRecord[]
  → resolveCustomerForRecord()  Cust Code (cached link) → vehicle VIN/regNo
                                  → unmatched → topserv_unmatched_transactions
  → recordToTransactionInput()  maps to a transactions row; skips (with a
                                  reason) if date/amount/shape don't qualify
  → INSERT transactions          idempotent on (source_system, external_reference)
  → calculateAndPersistEarning() rule matching → tier multiplier → points_ledger
                                  → points_lots (see §6)
  → integration_logs row updated with counts
```

`src/lib/topserv/sync.ts` (`syncFinancialReportRecords`) is the single
entry point for this. Two callers use it identically:

- `scripts/sync-topserv-day.ts` — CLI, reads a local folder.
- `web/src/app/admin/(protected)/integration/upload/actions.ts` — admin
  uploads files through the browser; they're written to a temp
  directory, the *same* `ingestTopServDirectory` + `syncFinancialReportRecords`
  calls run, temp files are cleaned up.

There is deliberately no third code path — confirmed with the business
(migration `0015`) that there won't be one: Toyota's TopServ access is
too restricted for an API/webhook/DB-pull, so the browser upload path
is permanent, not interim (see §15).

**Customer resolution here is not the same as portal-signup matching.**
The Financial Report shape carries no mobile number — only a dealer-
scoped "Cust Code" and vehicle VIN/registration. `resolve-customer.ts`
resolves via a cached `(dealer_code, cust_code)` link on `customers`,
falling back to vehicle VIN/registration lookup (which also backfills
that cache). Unresolvable invoices go to `topserv_unmatched_transactions`
for admin review (`/admin/integration`) — never guessed off the
customer name alone.

### 5.3 Scheduling

No automated/scheduled sync exists, and none is planned. `scripts/sync-topserv-day.ts`
and the admin upload page are both manually triggered — confirmed with
the business as the permanent state, not a gap waiting on a decision
(see §15 and `BUSINESS_RULES.md`). Each of the 18 branches' own staff
runs this by hand every day.

## 6. Point calculation pipeline

```
Transaction (posted, service_billing)
  → findApplicableRule()   published loyalty_rules matching event_type/
                             department/category, within effective window
                             → 0 matches: not eligible, reason given
                             → 2+ matches: RuleConflictError (never guesses)
  → computeBasePoints()     floor(amount / base_rate)   [rate-type rules]
  → tier multiplier          from getCustomerTierSnapshot() (see §7),
                              overrides the rule's default via
                              calculatePoints()'s tierMultiplierOverride
  → finalPoints = floor(basePoints × tierMultiplier × campaignMultiplier)
  → points_ledger row        movement_type = 'earning', metadata records
                              the basePoints/multiplier breakdown
  → points_lots row          issued_at = transaction date, expires_at =
                              issued_at + POINT_VALIDITY_MONTHS
```

`calculate.ts` and `ledger.ts` are pure functions — no I/O, fully unit-
tested independent of any database. `persist.ts` is the only place that
reads `loyalty_rules` and writes `points_ledger`/`points_lots`.

Eligible amount is always the transaction's `amount` column, which is
TopServ Financial Report's `Total Invoice Amt Before Round Off` (tax-
inclusive, invoice-level) — never a line-item subtotal.

## 7. Tier engine

`src/lib/loyalty/tier.ts`. Thresholds and multipliers are rows in
`loyalty_tiers`, not constants — Silver (₹15k, 1x), Gold (₹30k, 1.5x),
Platinum (₹60k, 2x) as currently seeded.

Qualifying spend = sum of the customer's `posted` transaction amounts,
company-wide across all showrooms, within a window determined by
`system_configuration.LOYALTY_TIER_PERIOD` — **confirmed as
`rolling_12_months`** (today minus 12 months, recalculated on every
evaluation; `calendar_year`/`anniversary_year` also exist in
`computePeriodWindow()` as data-driven alternatives but rolling 12
months is the actual business rule, migration `0014`). Tier boundary
rule: spend `>=` threshold qualifies for that tier (₹15,000 exactly →
Silver). Upgrades and downgrades both happen continuously as spend
enters and ages out of the trailing window — there is no fixed annual
reset date to wait for.

**No proration needed.** The business's first choice was a fixed
calendar year (Jan 1 reset, migration `0011`), which required scaling
down a mid-year joiner's threshold so they weren't held to a full
year's spend for months they weren't a customer yet
(`customer_tier_threshold_overrides`, `monthsRemaining`/
`proratedThreshold` in `tier.ts`). That decision was reversed (migration
`0014`): a rolling window is personalized per customer by construction
— it's always "the last 12 months," identically, for every customer
regardless of join date — so the proration problem doesn't exist under
this rule. The entire mechanism (table, functions, and the
`getCustomerTierSnapshot` branch that called them) was deleted rather
than left dormant, since it has no meaning under `rolling_12_months`.

The multiplier for a customer's *current* transaction is computed from
their qualifying spend *including* that same transaction (it's already
been inserted into `transactions` by the time the tier snapshot runs).
This is a known, intentional-for-now behavior worth business review —
see `BUSINESS_RULES.md`.

## 8. Authentication

Two entirely separate principal types share one Supabase Auth
`auth.users` table, distinguished by which link table has a matching
`auth_user_id`:

- **Customers** — `customer_accounts.auth_user_id`. Identity is a
  synthetic email (`{account-id}@customer.nippontoyota.internal`)
  backing a **password the customer chooses and remembers themselves**
  (`src/lib/auth/password.ts`) — session issuance underneath is genuine
  Supabase Auth either way.
- **Admins** — `admin_users.auth_user_id`. Real email+password, no
  self-signup.

**Why password instead of OTP**: the original design (still intact,
just unused — `src/lib/auth/otp.ts`, `session.ts`, `notifications/`)
generated and hashed a real OTP, delivered through a swappable
`NotificationService`. It was never wired to a real SMS provider
because sending OTP SMS in India requires DLT template registration
with TRAI — a real bureaucratic hurdle, not just "get a Twilio
account". Password auth was chosen instead specifically to avoid that
dependency entirely, at the cost of the OTP flow's phone-verification
guarantee (a customer's mobile number is matched against Nippon
records the same way, but the number itself is never confirmed to be
theirs the way a delivered code would confirm it). If WhatsApp Business
API access or SMS DLT registration becomes available later, the OTP
path can be re-enabled without rebuilding — `customer_accounts`,
`otp_codes`, and the matching logic are unchanged; only which module
`web/src/app/actions.ts` calls would need to change back.

`web/src/proxy.ts` (Next.js 16's replacement for `middleware.ts`) does
only a coarse check — "is there a session at all" — and redirects
unauthenticated visitors away from protected prefixes. It deliberately
does **not** redirect an already-authenticated visitor away from a
login page, because "authenticated" doesn't mean "the right kind of
principal" (a customer session hitting `/admin/login` is a real,
expected case, not a security event). Each login page does its own
precise check instead (`getCurrentAdminContext()` /
`getCurrentCustomerContext()`) and redirects only if that specific
principal type resolves.

## 9. Notifications

`src/lib/notifications/` defines a `NotificationService` interface
(`send(event)`) so delivery channel is swappable, with one provider
(`ConsoleNotificationProvider`, logs to the server console). Currently
**dormant** — nothing in the active password-auth flow calls it, since
OTP delivery is what it existed for (§8). No real SMS/WhatsApp/email/
push provider is wired up. None of the typed event kinds (`otp`,
`welcome`, `points_earned`, `tier_upgraded`, `points_expiring_soon`)
are triggered by anything today; this remains ready for whenever
customer notifications (tier upgrades, points earned, etc.) are built.

## 10. Configuration

`system_configuration` (`0002`) holds cross-cutting rules that must not
be hard-coded: tier period, point validity window, allocation method,
redemption parameters, the TopServ eligible-amount source, and the
department assumption for Financial Report invoices. Every row has
`is_confirmed`. `ConfigStore.requireConfirmed()` throws
`ConfigNotConfirmedError` if code tries to use an unconfirmed value for
something consequential (redemption); `getWithDefault()` is for values
with a safe working default (e.g. tier period) that don't block
day-to-day operation while still being flagged not-yet-signed-off.

Rates that are already versioned/approvable (the point earn rate, tier
thresholds/multipliers) live in `loyalty_rules`/`loyalty_tiers` instead
— `system_configuration` doesn't duplicate that authority.

Admins edit these at `/admin/configuration` (SUPER_ADMIN only), which
also displays the confirmed/TBD status and each row's description.

## 11. Security posture

- **No RLS policies exist.** Every server-side read/write uses the
  Supabase **service role key**, which bypasses RLS entirely. This is
  safe *only* because every customer-facing and admin-facing data
  function re-derives its scope (customerId, adminId, role) from a
  freshly-verified session on every call — never from a client-supplied
  id — and because the service role key never reaches the browser.
  This is explicitly **not** defense-in-depth: if any future code path
  forgets that discipline, there is nothing at the database layer to
  catch it. Real RLS policies are blocked on an unresolved business
  decision (branch-scoped vs. system-wide customer visibility — see
  `BUSINESS_RULES.md`) and should be a priority before this handles
  real customer data at scale.
- **Migration 0010** exists because tables created via a directly-
  connected CLI migration (`supabase db push --db-url`) don't
  automatically inherit Supabase's usual `anon`/`authenticated`/
  `service_role` grants. It grants `service_role` full access and sets
  `ALTER DEFAULT PRIVILEGES` so future tables inherit it too —
  deliberately does **not** grant `anon`/`authenticated` anything,
  since there's no RLS yet to make that safe.
- **Secrets** live in `.env` (root) / `web/.env.local`, both gitignored.
  The service role key is never used in any browser-reachable code path
  — only in Server Actions/Components and CLI scripts.
- **Audit logging** (`audit_logs`, append-only) covers every admin
  mutation: point adjustments, reversals, offer/reward CRUD,
  configuration changes, admin status changes. Not yet covered: admin
  login/failed-login events, customer-side events.
- **Customer passwords** are handled entirely by Supabase Auth (never
  touched or logged by application code) with an 8-character minimum
  enforced at signup. Login returns the same generic "Incorrect mobile
  number or password" whether the mobile isn't registered or the
  password is wrong (anti-enumeration) — same principle the dormant OTP
  path used. **Not yet built**: any rate-limiting on login attempts
  beyond whatever Supabase Auth applies by default — see `BUSINESS_RULES.md`.

## 12. Known bugs and gaps

An 8-angle code review (see project history) found 10 issues in the
Phase 1-2 backend. The two most severe were fixed in migration `0012`
(2026-08-17), after several later phases had already been built on top
of them:

- **Fixed** — a transaction could be inserted and then never processed
  for earning if the calculation step failed after that insert; the
  idempotency check on later re-runs would then treat it as "already
  handled," permanently. `transactions.points_processed_at` now
  distinguishes "reached a terminal outcome" from "never got there" —
  `src/lib/topserv/sync.ts` and the admin resolve-unmatched action both
  retry a transaction found with this still null instead of skipping it
  as a duplicate.
- **Fixed** — `points_lots` allocation (`applyAllocation` /
  `processExpiredLots`) was a non-atomic read-then-write from the Node
  process, not a locked SQL statement — concurrent admin adjustments or
  expiry runs against the same lot could lose an update. Replaced with
  `consume_points_lot`/`expire_points_lot`, two Postgres functions using
  `SELECT ... FOR UPDATE` plus an explicit `UPDATE` inside one atomic
  call — genuinely race-safe, not just usually fine. Live-verified: a
  manual point removal correctly decremented a lot's `remaining_points`
  through the new RPC, matching the ledger entry exactly.
- **Still open** — the tier multiplier for a transaction includes that
  same transaction's own amount in the qualifying-spend calculation
  (§7) — a real business-rule question, not purely a bug, worth
  explicit sign-off.

Two structural issues fixed during this build, worth knowing if
touching routing/auth again:

- Next.js layouts wrap every nested route, including a login page
  placed under the same segment — hence the `(protected)` route group
  under `/admin` (§4).
- `current-customer.ts` originally used `.single()` instead of
  `.maybeSingle()`, so a non-customer session (e.g. an admin) hitting a
  customer page would 500 instead of gracefully redirecting.

## 13. Deployment status

Not deployed anywhere. Development only: `web/` runs via `next dev`
against a live Supabase project; the root package's scripts run via
`node dist/scripts/*.js` after `tsc`. No hosting platform, CI, or
production environment has been chosen. See `SETUP.md` for what's
needed to run this locally today, and `BUSINESS_RULES.md` for what
still needs a decision before a production deployment would be
responsible.

## 14. Redemption and staff-awarded points

Added in migration `0013`, sourced from `Loyalty_Redemption_Plan.xlsx`
and confirmed with the business (structured review, two rounds of
clarifying questions, explicit "Proceed" — see chat history). Two
distinct features, both deliberately built as extensions of existing,
already-audited machinery rather than new engines:

**Redemption** (`src/lib/loyalty/redemption.ts`) is entirely
staff-mediated — never customer self-service, never a TopServ
integration. It reuses `adjust.ts`'s exact lot-allocation path
(`allocatePoints`/`applyAllocation`, atomic via the `consume_points_lot`
RPC from migration `0012`), with two additions specific to redemption:

- A category, which is a `rewards` row — migration `0013` repurposes
  that table's `required_points` column to mean "cap per redemption
  event" for these rows, not "catalog item cost". Reusing `rewards`
  (and its existing admin CRUD) was a deliberate choice over a new
  table.
- A hard block, not a silent under-allocation, when the requested
  points exceed the customer's actual `customer_points_summary.available_points`
  — unlike a manual adjustment's admin-override tolerance, this is a
  real discount handed to the customer in person. The eligibility check
  itself (`evaluateRedemption()`) is a pure function, separated from the
  DB calls specifically so the cap/balance logic has unit tests
  independent of Supabase (`src/lib/loyalty/__tests__/redemption.test.ts`).

Entry point: `redeemCustomerPointsAction` in
`web/src/app/admin/(protected)/customers/actions.ts`, surfaced as a
"Redeem points" form alongside the existing manual-adjustment form on
`/admin/customers/[id]`. Restricted to `SUPER_ADMIN`/`LOYALTY_ADMIN` —
the three narrow award roles do not get redemption authority, only
award authority (below).

**Staff-awarded flat points** (`src/lib/loyalty/staff-award.ts`) cover
six earning events with no TopServ or other system data source
(referrals, insurance renewals, repurchase bonuses — see
`BUSINESS_RULES.md` for the full list and point values). These reuse
`calculate.ts`'s existing `calculation_type = 'flat'` support (no
engine change needed) and still create a `points_lots` row so the
awarded points expire on the normal 24-month schedule — but bypass the
transaction/`calculatePoints()` pipeline entirely, since these are
confirmed **never tier-multiplied**, unlike `service_billing`.

Idempotency has no natural system-of-record reference (confirmed:
"for now, this" — UTRUST/Insurance/Sales don't have their own
reference-number tooling), so it's a free-text `reference` field per
event, enforced by insert-first-catch-duplicate-key against a unique
`(event_type, reference)` constraint on `staff_awarded_events` —
matching the same idempotency pattern used for TopServ transactions and
customer signup mobile numbers, just scoped per category instead of
globally.

Three new narrow admin roles (`SALES_COUNTER`, `UTRUST`, `INSURANCE`)
each get exactly one award-entry page
(`web/src/app/admin/(protected)/awards/{sales-counter,utrust,insurance}/page.tsx`,
sharing one `AwardForm` client component and one `awardPointsAction`
Server Action). Confinement to that single page is enforced
server-side, not just by hiding nav links — Next.js App Router's Server
Component layouts have no direct pathname access, so `proxy.ts`
propagates the request pathname via an `x-pathname` header, which
`admin/(protected)/layout.tsx` reads via `headers()` and uses to
redirect a narrow-role admin back to their own page if they land
anywhere else (via `NARROW_ROLE_PAGES` — see §4 and §15). Award
categories specifically (which of the six each of the three roles can
submit) live in `STAFF_AWARD_ROLE_PAGES`
(`web/src/lib/data/staff-award-roles.ts`), consumed by the nav and
`allowedEventTypesForRole()` in the Server Action.

## 15. Branch-locked TopServ upload (`BRANCH_OPERATOR`)

Added in migration `0015`. Confirmed with the business: the daily
manual upload at `/admin/integration/upload` (§5.3) is the permanent
TopServ integration mechanism, and each of the 18 real branches'
**own staff** performs it — not a central ops team. That turns the
existing upload page (previously open to any `SUPER_ADMIN`/
`LOYALTY_ADMIN`, free-text dealer/branch code fields) into a real
access-control problem: 18 people now need a login that can upload
*only for their own branch*, with no way to select or claim a
different one.

**Why this narrow role is shaped differently from the other three.**
`SALES_COUNTER`/`UTRUST`/`INSURANCE` (§14) each map deterministically
to one fixed page and one fixed category set — a static
`Record<AdminRole, ...>` lookup is enough. `BRANCH_OPERATOR` can't work
that way: every branch operator shares the *same* role, but each is
locked to a *different* branch. The lock instead uses
`admin_users.home_dealer_id` (a `dealers(id)` foreign key that existed
as an unused placeholder since migration `0007`'s own note about
branch-scoping — see `BUSINESS_RULES.md` issue #13) — resolved per
admin at request time, not from a static table.

**Page confinement** is now generalized rather than duplicated per
narrow role: `NARROW_ROLE_PAGES`
(`web/src/lib/data/narrow-admin-roles.ts`) maps every narrow role
(including `BRANCH_OPERATOR`) to just `{ path, label }`, and both
`admin/(protected)/layout.tsx` (the actual redirect) and `admin-nav.tsx`
(the matching sidebar) read this one map. `STAFF_AWARD_ROLE_PAGES`
still exists separately for the award-category data that has no
meaning for `BRANCH_OPERATOR`.

**The dealer/branch codes are never trusted from the client.** The
upload form (`upload-form.tsx`) renders them as read-only text for a
`BRANCH_OPERATOR` (via hidden inputs, so the form still submits
*something*), but `uploadAndSyncAction` ignores whatever a POST body
actually contains for that role and re-derives both values itself:

```
admin.role === 'BRANCH_OPERATOR'
  → look up dealers row by admin.homeDealerId
      → not found / inactive → reject, don't guess
      → branchCode = dealers.branch_code
  → dealerCode = system_configuration.TOPSERV_DEALER_CODE
```

`TOPSERV_DEALER_CODE` (e.g. `GR034`) is a single config value, not a
per-dealer column — confirmed with the business that TopServ's "Dealer
Code" (the registered dealer group) is the same across every branch,
unlike "Branch Code" (`dealers.branch_code`, e.g. `CO01B`) which
identifies the individual showroom and is genuinely per-branch.

`scripts/create-admin.ts --role BRANCH_OPERATOR` requires
`--branch-code`, which it resolves to a `dealers.id` and stores as
`home_dealer_id` at creation time — the only way this link gets set,
matching the existing "no admin self-signup" model.

**Read-only visibility into their own history.** A `BRANCH_OPERATOR` is
confined to `/admin/integration/upload` and has no access to
`/admin/integration`'s cross-branch sync log — but without *some*
visibility, a branch has no way to notice a silently-failed upload
(wrong file shape, wrong date) except by asking a central admin to
check on their behalf. The upload page itself now also renders that
one branch's own recent `integration_logs` rows and any of its
`topserv_unmatched_transactions` still pending review
(`listIntegrationRuns`/`listPendingUnmatchedTransactions` in
`web/src/lib/data/admin-integration.ts`, both already `branchCode`-
filterable — this was the one piece of the design that hadn't been
wired into the page yet). Resolving an unmatched transaction still
requires a `SUPER_ADMIN`/`LOYALTY_ADMIN` at `/admin/integration` — a
branch operator can see that something needs attention, not act on it.
