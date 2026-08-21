// Nippon Toyota Loyalty Program — earning calculation pipeline.
//
// Transaction -> Eligibility -> Base rate -> Tier multiplier
//             -> Campaign multiplier -> Final points
//
// Tier and campaign stages are always executed and always present in
// the output breakdown, even though no qualification logic exists yet
// (both multipliers are sourced from the rule's fixed defaults, 1.0).
// This is deliberate: see project plan section 2.3 — do not rebuild
// the pipeline shape when Phase 8 (Tier) and the campaign phase land.
//
// The engine never silently applies a rule it isn't sure about. If no
// rule matches, or the rule isn't published, or the transaction falls
// outside the rule's min/max bounds, the result is `eligible: false`
// with a reason — never a silent zero.

import type { CalculationResult, LoyaltyRule, Transaction } from './types';

export function findApplicableRule(
  rules: LoyaltyRule[],
  txn: Transaction
): LoyaltyRule | null {
  const now = new Date(txn.occurredAt).getTime();

  const candidates = rules.filter((r) => {
    if (r.status !== 'published') return false;
    if (r.eventType !== txn.transactionType) return false;
    if (r.department && r.department !== txn.department) return false;
    if (r.category && r.category !== txn.category) return false;

    const from = r.effectiveFrom ? new Date(r.effectiveFrom).getTime() : -Infinity;
    const to = r.effectiveTo ? new Date(r.effectiveTo).getTime() : Infinity;
    return now >= from && now <= to;
  });

  if (candidates.length === 0) return null;

  // More than one published, effective, matching rule is a
  // configuration error, not something to guess about. The plan
  // (section 7) requires this to route to exception handling rather
  // than silently pick one. This engine deliberately does not resolve
  // that ambiguity itself.
  if (candidates.length > 1) {
    throw new RuleConflictError(candidates);
  }

  return candidates[0];
}

export class RuleConflictError extends Error {
  constructor(public readonly conflictingRules: LoyaltyRule[]) {
    super(
      `Multiple published rules match this transaction: ${conflictingRules
        .map((r) => `${r.id} v${r.version}`)
        .join(', ')}. Requires manual resolution, not automatic selection.`
    );
    this.name = 'RuleConflictError';
  }
}

export interface CalculatePointsOptions {
  // Real tier multiplier from src/lib/loyalty/tier.ts, computed against
  // the customer's qualifying spend. When omitted, falls back to the
  // rule's fixed default (1.0 today) — this is the same no-op behavior
  // this pipeline has always had, now overridable rather than replaced,
  // per this file's header comment on why the stage must not be
  // restructured.
  tierMultiplierOverride?: number;
}

export function calculatePoints(
  txn: Transaction,
  rules: LoyaltyRule[],
  options: CalculatePointsOptions = {}
): CalculationResult {
  if (txn.status !== 'posted') {
    return notEligible(`Transaction status is '${txn.status}', not 'posted'.`);
  }

  const rule = findApplicableRule(rules, txn);
  if (!rule) {
    return notEligible(
      `No published loyalty rule matches event type '${txn.transactionType}' for this transaction at the transaction time.`
    );
  }

  if (rule.minAmount != null && txn.amount < rule.minAmount) {
    return notEligible(
      `Transaction amount ${txn.amount} is below the rule's minimum ${rule.minAmount}.`,
      rule
    );
  }
  if (rule.maxAmount != null && txn.amount > rule.maxAmount) {
    return notEligible(
      `Transaction amount ${txn.amount} exceeds the rule's maximum ${rule.maxAmount}.`,
      rule
    );
  }

  const basePoints = computeBasePoints(txn, rule);

  const tierMultiplier = options.tierMultiplierOverride ?? rule.defaultTierMultiplier;
  const campaignMultiplier = rule.defaultCampaignMultiplier;

  const finalPoints = Math.floor(basePoints * tierMultiplier * campaignMultiplier);

  return {
    eligible: true,
    finalPoints,
    breakdown: {
      basePoints,
      tierMultiplier,
      campaignMultiplier,
    },
    ruleId: rule.id,
    ruleVersion: rule.version,
  };
}

function computeBasePoints(txn: Transaction, rule: LoyaltyRule): number {
  switch (rule.calculationType) {
    case 'rate': {
      if (!rule.baseRate || rule.baseRate <= 0) {
        throw new Error(
          `Rule ${rule.id} is calculation_type 'rate' but has no valid base_rate.`
        );
      }
      // Floor, not round — under-award on partial points rather than
      // over-award. Exact rounding policy is still open; revisit if
      // the VP specifies otherwise.
      return Math.floor(txn.amount / rule.baseRate);
    }
    case 'flat': {
      if (rule.flatPoints == null) {
        throw new Error(
          `Rule ${rule.id} is calculation_type 'flat' but has no flat_points value.`
        );
      }
      return rule.flatPoints;
    }
    case 'multiplier_only':
      return 0;
    default:
      throw new Error(`Unknown calculation_type on rule ${rule.id}`);
  }
}

function notEligible(reason: string, rule?: LoyaltyRule): CalculationResult {
  return {
    eligible: false,
    reason,
    finalPoints: 0,
    breakdown: { basePoints: 0, tierMultiplier: 1, campaignMultiplier: 1 },
    ruleId: rule?.id ?? null,
    ruleVersion: rule?.version ?? null,
  };
}
