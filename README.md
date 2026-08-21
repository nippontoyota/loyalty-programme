# Nippon Toyota Loyalty Program

A customer loyalty program spanning Nippon Toyota's ~12-13 showrooms,
built on top of TopServ (the existing billing/transaction system):
customers earn points automatically from TopServ-billed service
invoices, track them in a portal, and admins manage customers, offers,
rewards, and configuration through a separate admin portal.

**Documentation:**
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how it's built: system
  design, database, the TopServ integration pipeline, point/tier
  calculation, security posture, and known gaps.
- [`docs/BUSINESS_RULES.md`](docs/BUSINESS_RULES.md) — which rules are
  confirmed vs. still need a business decision (redemption rate, tier
  qualification period, RLS/visibility scoping, and more).
- [`docs/SETUP.md`](docs/SETUP.md) — get it running locally.

## What's built

- **Loyalty engine** — rule-based point calculation (₹100 = 1 point,
  tier multipliers), an append-only points ledger, lot-level 24-month
  expiry with FIFO allocation, reversals, and audited manual admin
  adjustments.
- **TopServ integration** — parses all four real TopServ export shapes,
  resolves invoices to customers, idempotently creates transactions and
  awards points. Currently triggered manually (CLI or an admin browser
  upload) — see `BUSINESS_RULES.md` for why scheduled automation isn't
  built yet.
- **Customer portal** (`/`, `/login`, `/dashboard/*`) — phone-based
  signup/login with a customer-chosen password (not OTP — see
  `docs/ARCHITECTURE.md` §8 for why), points balance and history, tier
  progress, offers, and rewards browsing (redemption itself stays
  disabled until its conversion rate is confirmed).
- **Admin portal** (`/admin/*`) — RBAC-gated (SUPER_ADMIN / LOYALTY_ADMIN
  / VIEW_ONLY), dashboard stats, customer search/profile with point
  adjustment and invoice reversal, offers/rewards CRUD, configuration
  editor, TopServ sync history + unmatched-invoice resolution queue,
  and an audit log viewer.

## Structure

```
src/lib/        backend domain logic (TopServ parsing, loyalty engine,
                 customer matching, auth/OTP, config, audit) — plain
                 TypeScript, no web framework
web/            Next.js 16 app — customer + admin portals, imports
                 src/lib/ directly (no separate API layer)
supabase/       database migrations
scripts/        CLI entry points (TopServ sync, admin bootstrap)
test/           fixtures for TopServ parser tests
```

## Quick start

```bash
npm install
# create a Supabase project, apply supabase/migrations/, fill in .env
# and web/.env.local — see docs/SETUP.md for the full walkthrough
npm run create-admin -- --email you@example.com --password "..." --name "Your Name" --role SUPER_ADMIN
cd web && npm run dev
```

```bash
npm test              # backend unit tests (132 tests)
npx tsc --noEmit       # type-check (both workspaces have their own)
```

Full instructions: [`docs/SETUP.md`](docs/SETUP.md).
