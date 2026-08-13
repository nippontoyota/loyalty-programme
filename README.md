# Nippon Toyota Loyalty Program — Build Log

## What this is

The first vertical slice: Transaction → Rule Evaluation → Points →
Ledger → Balance, for **earning only**. Nothing else.

## What's actually built and verified

- `supabase/migrations/0001_init_core_schema.sql` — customers, vehicles,
  dealers, transactions, loyalty_rules, points_ledger, and a
  `customer_balances` view (balance is always derived, never stored).
  Seeded with exactly one published rule: ₹100 = 1 point.
- `src/lib/loyalty/calculate.ts` — the calculation pipeline. Ran and
  verified against 6 scenarios in `scripts/simulate.ts`, including the
  two failure modes the plan explicitly requires to be handled, not
  ignored:
  - **Rule conflict** (two published, matching, effective rules) throws
    `RuleConflictError` instead of silently picking one.
  - **No matching rule / ineligible transaction** returns
    `eligible: false` with a stated reason, never a silent zero.
- `src/lib/loyalty/ledger.ts` — turns a calculation result into a
  ledger entry, or `null` if nothing should be written.

## What's stubbed, not built

- **Tier multiplier** — always 1.0, applied on every calculation, no
  tier table, no qualification logic. Kept as a live pipeline stage so
  adding real tiers later doesn't require restructuring the calculation.
- **Campaign multiplier** — same treatment, same reason.
- **`redemption` / `expiry`** — valid `movement_type` values in the
  ledger schema; nothing produces them yet.

## What's deliberately NOT here

Rewards, redemptions, referrals, repurchase, tier qualification,
campaigns, RBAC/auth, WhatsApp, notifications, reporting. None of these
tables exist. Do not build against tables that aren't in the migration.

## Still blocked on VP / legal decisions before the next phases

- **VP approval mechanism** (system role vs magic-link) — `loyalty_rules`
  has a placeholder `approved_by_reference` text column that assumes
  neither option. Resolve before building the approval workflow itself.
- **Branch-scoped vs system-wide customer visibility (#13)** — no RLS
  policies exist yet. This blocks Phase 4 (RBAC), not this slice.
- **RBI/PPI classification** — blocks Phase 2 architecture sign-off,
  not this slice, but should not keep slipping.
- Redemption caps, conversion rates, approval threshold, rounding
  policy confirmation — blocks Phase 9, not this slice.

## Running the proof

```
npm install -g typescript   # or use local devDependency in real repo
npx tsc
node dist/scripts/simulate.js
```
