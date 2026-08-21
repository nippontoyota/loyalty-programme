# Business Rules — Confirmed vs. TBD

Per the project brief's own requirement: this document does not let the
system silently assume anything the business hasn't actually signed off
on. Every rule below is either **CONFIRMED** (on record, safe to build
against and to communicate to customers) or **TBD** (a working default
exists so the system functions, but it is a placeholder, not a
decision).

Live values as of this writing are pulled directly from
`system_configuration`, `loyalty_rules`, and `loyalty_tiers` — if this
file and the database ever disagree, the database is correct; update
this file. Admins can view/edit the confirmed/TBD status at
`/admin/configuration`.

---

## CONFIRMED RULES

### Point earning rate
**₹100 spent = 1 point.** Rate-based, `floor(eligible_amount / 100)` —
partial points are dropped, never rounded up. Stored as a versioned row
in `loyalty_rules` (`event_type = 'service_billing'`, `base_rate = 100`,
`status = 'published'`), not a hard-coded constant, so a rate change is
a new rule version, not a deploy.

### Eligible amount
The **final billed amount including tax** — never a pre-tax subtotal,
never a line-item total. Concretely: TopServ's Financial Report export
column `Total Invoice Amt Before Round Off`
(`system_configuration.TOPSERV_ELIGIBLE_AMOUNT_SOURCE`). This was a
necessary technical decision made during this build because TopServ's
Financial Report and Cost-and-Sale Report exports disagree with each
other on this figure for the same invoice — Financial Report was
chosen because it's invoice-level (one row per invoice, cleanly keyed)
and matches the brief's "total including tax" instruction. If the
business's understanding of "eligible amount" differs from this
column, this needs to be revisited explicitly.

### Only TopServ-billed items qualify
Only transactions with `source_system = 'topserv'`, sourced from the
Financial Report shape specifically, generate points. Manually-entered
or other-system transactions do not (none currently exist as an input
path).

### Point validity
**24 months from the date of issuance**, tracked per earning event
(lot-level, not a global expiry date) — `system_configuration.POINT_VALIDITY_MONTHS = 24`.

### Loyalty tiers
| Tier | Annual spend threshold | Multiplier |
|---|---|---|
| Silver | ₹15,000 | 1x |
| Gold | ₹30,000 | 1.5x |
| Platinum | ₹60,000 | 2x |

Boundary rule: spend `>=` threshold qualifies (₹15,000 exactly →
Silver). Stored as data in `loyalty_tiers`, not constants.

**Important nuance**: these figures came directly from the project
brief provided at the start of this build, not from a fresh, independent
confirmation by Nippon Toyota business stakeholders through this
system's own review process. They're listed here as confirmed because
the brief stated them as current business rules and the system has been
built to treat them that way — but if they haven't actually been signed
off internally at Nippon Toyota, that should happen before customers
see them. They're stored as editable data specifically so that
correction is a two-minute admin task, not a code change.

### Tier qualification period
**Rolling 12 months from today — not a fixed calendar year.** Qualifying
spend accumulates **company-wide across all showrooms**, not per-branch,
over the trailing 12 months, recalculated on every evaluation. Tier
upgrades and downgrades both happen continuously as old spend ages out
of the window and new spend enters it — there is no fixed annual reset
date. This was previously TBD, then briefly confirmed as a fixed
calendar year (migration `0011`); the business has since reversed that
decision in favor of rolling 12 months (migration `0014`).
`system_configuration.LOYALTY_TIER_PERIOD` is marked confirmed
accordingly.

A rolling window is personalized per customer by construction — it's
always "the last 12 months," for everyone, regardless of join date — so
it never needed the first-year threshold proration that the calendar-year
rule required. That proration mechanism (`customer_tier_threshold_overrides`,
`monthsRemaining`/`proratedThreshold` in `src/lib/loyalty/tier.ts`) has
been removed entirely along with the calendar-year decision, not kept
around as a dormant option.

### Idempotency
The same TopServ invoice can never be processed twice — enforced by a
database uniqueness constraint (`transactions (source_system, external_reference)`),
not application-level deduplication logic alone.

### Reversal semantics
A cancelled/refunded invoice's earned points are always fully clawed
back via an offsetting ledger entry — the original earning entry is
never deleted, and the reversal is for the full original amount
regardless of how much has since been spent/expired elsewhere (this can
take a balance negative; that's expected, not a bug, and is visible on
the admin customer profile).

### Redemption — staff-mediated only, category-capped
Sourced from `Loyalty_Redemption_Plan.xlsx`, confirmed with the business
(two rounds of clarifying questions, explicit "Proceed"; migration
`0013`). **Redemption is never customer self-service and never a
TopServ integration** — a customer redeems only in person at the
showroom, where a staff member looks at the customer's balance and
deducts points on their behalf via `/admin/customers/[id]` ("Redeem
points"). The rewards page in the customer portal (`/dashboard/rewards`)
is informational-only — it lists categories and their caps and tells
the customer to ask their Service Advisor; there is no redeem action a
customer can trigger themselves.

- **Conversion rate**: 1 point = ₹1
  (`system_configuration.REDEMPTION_CONVERSION_RATE`, confirmed).
- **No minimum redemption floor** — any positive balance can be
  redeemed, subject only to the category cap below
  (`MINIMUM_REDEMPTION_POINTS = 0`, confirmed).
- **Category caps, not a global percentage-of-bill cap.** Each
  redemption category is a row in the existing `rewards` table, with
  `required_points` repurposed to mean "max points redeemable per
  redemption event" rather than "catalog item cost":

  | Category | Cap per redemption |
  |---|---|
  | Spare Parts/Accessories | 250 pts |
  | Tyre | 250 pts |
  | Battery | 250 pts |
  | TGloss (Regular) | 250 pts |
  | DIY | 250 pts |
  | Insurance Renewal | 250 pts |
  | TGloss (at Insurance Renewal) | 500 pts |
  | TGLOSS combo works | 500 pts |

  The old `REDEMPTION_CAP` and `REDEMPTION_ELIGIBLE_CATEGORIES` config
  keys are superseded by this table and no longer used.
- **Never exceeds the customer's actual balance.** Unlike a manual
  admin adjustment (which can push a balance negative under admin
  override authority), a redemption request that exceeds the customer's
  current available points is rejected outright rather than partially
  allocated — this is a real discount handed to the customer in person,
  not a bookkeeping correction. See `evaluateRedemption()` in
  `src/lib/loyalty/redemption.ts`.
- **Deliberately excluded (confirmed "for later"):** the seasonal/
  personalized redemption plan, and a "max redemption on two items per
  week" rule mentioned in the source spreadsheet but not yet defined.

### Points are a discount mechanism, not a payment instrument (RBI/PPI)
Confirmed with the business: these points are **not** a Prepaid Payment
Instrument under RBI's Master Directions, and don't need PPI licensing.
The design as built matches the closed-loop discount pattern RBI's own
framework excludes from PPI classification, on every count that
matters — points are **non-cashable** (never withdrawable as money,
only applied as a discount), **non-transferable** (no customer-to-
customer transfer, gifting, or secondary market), **closed-loop**
(redeemable only at Nippon Toyota's own showrooms against Nippon
Toyota's own services, never a third party), and **staff-mediated**
rather than a self-service wallet a customer "spends" from directly.
This is the same shape as most retail/dealership loyalty programs
operating in India without a PPI license.

**This holds only as long as the design stays this shape.** If any of
the following are ever added, this needs re-examination, since each one
moves the system toward what RBI *does* regulate: redeeming points for
cash, transferring points between customers, redeeming at a third-party
merchant/partner, or any self-service "spend" flow that functions like
a wallet rather than an in-person staff-applied discount.

### Staff-awarded flat-point earning categories
Six earning events have no TopServ or other system data source — they
are entered manually by staff through three new narrow-access admin
roles, confirmed with the business (migration `0013`). These are
**flat point amounts, never tier-multiplied** (confirmed: the tier
multiplier applies only to the service-billing/TopServ side, not to
referrals or bonuses):

| Event | Points | Role |
|---|---|---|
| New car referral | 1,000 | Sales/Counter |
| Repurchase bonus | 1,000 | Sales/Counter |
| Used car referral (trade-in) | 500 | UTRUST |
| Used car referral (retail) | 500 | UTRUST |
| Repurchase + trade-in bonus | 1,500 | UTRUST |
| NTP → TP insurance renewal | 200 | Insurance |

Idempotency uses a **free-text reference field per event**
(confirmed: "for now, this" — no reference-number system exists yet in
UTRUST/Insurance/Sales' own tooling), enforced by a unique
`(event_type, reference)` constraint on `staff_awarded_events` — the
same reference can't be used twice for the same category, but can be
reused across different categories. SUPER_ADMIN and LOYALTY_ADMIN can
award any of the six categories; the three narrow roles are restricted
to their own page's categories (`STAFF_AWARD_ROLE_PAGES` in
`web/src/lib/data/staff-award-roles.ts`), enforced server-side both in
the Server Action and via route confinement in
`web/src/app/admin/(protected)/layout.tsx`.

### TopServ integration mechanism — daily manual upload, permanently
Confirmed with the business (migration `0015`): the browser upload page
(`/admin/integration/upload`) is the **permanent** integration
mechanism, not an interim one — Toyota's TopServ access is too
restricted for an API, webhook, or scheduled DB-pull. Each of the 18
real branches uploads its own daily export files by hand, indefinitely.

Each branch's **own staff** does this (confirmed), not a central ops
team — so a new narrow admin role, `BRANCH_OPERATOR`, is locked
server-side to exactly one branch's upload, the same "confined to one
page" pattern as `SALES_COUNTER`/`UTRUST`/`INSURANCE`. Unlike those
three, every `BRANCH_OPERATOR` shares this one role but a *different*
branch — the lock uses `admin_users.home_dealer_id` (a placeholder
column since migration `0007`, now used for the first time) rather than
a static per-role page table. The dealer/branch codes themselves are
never trusted from the client: `uploadAndSyncAction` derives both
server-side from the admin's own `home_dealer_id`, regardless of what a
POST request claims.

TopServ's "Dealer Code" (e.g. `GR034`) and "Branch Code" (e.g. `CO01B`,
stored on `dealers.branch_code`) are two different things — confirmed:
one Dealer Code for the entire network, shared by every branch
(`system_configuration.TOPSERV_DEALER_CODE`), so branch operators never
need to know or type it.

---

## TBD — REQUIRES BUSINESS DECISION

Each has a working default so the system isn't blocked, flagged
`is_confirmed: false` in `system_configuration` (or noted separately
where it isn't a config row at all).

| Rule | Current default | Why it's open |
|---|---|---|
| **Loyalty program start date** | Migration date (2026-08-14) — i.e. no historical backfill at all | No confirmed date for when historical TopServ transactions should start counting |
| **"Max two redemption items per week" rule** | Not implemented | Mentioned in `Loyalty_Redemption_Plan.xlsx` but explicitly deferred by the business ("for later") — not enforced anywhere yet |
| **Seasonal/personalized redemption plan** | Not implemented | Explicitly deferred by the business ("for later") — the current category caps are the standing baseline only |
| **TopServ Financial Report → department** | `'counter'` | The export carries no department column at all; `'counter'` (standard service billing) was assumed since `transactions.department` is a required field |
| **Tier multiplier self-inclusion** | The transaction that crosses a tier threshold gets the *new* tier's multiplier applied to itself | Not explicitly addressed by the brief — a real semantic choice, not just an implementation detail (see `ARCHITECTURE.md` §7) |
| **VP rule-approval mechanism** | Neither implemented — `loyalty_rules.approved_by_reference` is a placeholder free-text column | Open question: does the VP get a system role, or a magic-link approval flow? |
| **Branch-scoped vs. system-wide customer visibility** ("issue #13") | Nothing enforces branch scoping for regular admins; `admin_users.home_dealer_id` is now used for `BRANCH_OPERATOR`'s upload lock (migration `0015`), but not yet for scoping any other admin's customer/data visibility | Blocks writing real RLS policies (see `ARCHITECTURE.md` §11) |
| **Cancellation/refund signal from TopServ** | None exists — reversal is entirely admin-manual (`/admin/customers/[id]`, "Reverse" on an invoice) | The Financial Report export carries no status/cancellation column; no other TopServ feed has been identified that would carry this signal |
| **Customer auth mechanism** | Password-based (mobile number + a password the customer sets) | Switched from OTP because SMS OTP in India needs DLT template registration with TRAI — a real regulatory hurdle, not just a provider account. A phone number is matched against Nippon records the same way, but is never actually verified as belonging to the customer the way a delivered OTP would confirm. The original OTP implementation (`src/lib/auth/otp.ts`, `notifications/`) is intact and dormant, not deleted — swappable back in if WhatsApp Business API or DLT registration becomes available |
| **Password login rate limiting** | None beyond whatever Supabase Auth applies by default | No custom brute-force protection has been added for repeated failed password attempts on a customer account, unlike the old OTP flow's explicit rate limit |
| **Rounding policy** | Floor (under-award rather than over-award on partial points) | Stated as the safe default; revisit if the business specifies otherwise |

## Known code-level issues affecting rule correctness at scale

Not business decisions, but worth surfacing here because they affect
whether the confirmed rules above are actually enforced reliably under
concurrency — see `ARCHITECTURE.md` §12 for detail. The non-atomic
read-then-write pattern in point-lot allocation/expiry that could lose
updates under concurrent admin actions was fixed in migration `0012`
(`consume_points_lot`/`expire_points_lot` atomic RPCs). Remaining: a
transaction can still become permanently unprocessable if the earning
calculation fails partway through a sync run — not yet fixed.
