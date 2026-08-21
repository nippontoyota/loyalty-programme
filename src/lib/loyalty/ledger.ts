// Builds the points_ledger row(s) for a calculation result. Kept
// separate from calculate.ts so the calculation engine has no
// awareness of persistence — it only produces numbers and reasons.

import type { CalculationResult, LedgerEntry, Transaction } from './types';

export function buildLedgerEntry(
  txn: Transaction,
  result: CalculationResult
): LedgerEntry | null {
  if (!result.eligible || result.finalPoints === 0) {
    // Not eligible, or eligible for zero points (e.g. sub-threshold
    // rounding) — no ledger row. The transaction itself remains the
    // audit record of why nothing was earned; do not write a zero-point
    // ledger entry, it adds noise without adding information.
    return null;
  }

  return {
    customerId: txn.customerId,
    transactionId: txn.id,
    movementType: 'earning',
    points: result.finalPoints,
    ruleId: result.ruleId,
    ruleVersion: result.ruleVersion,
    description: `Earned via ${txn.transactionType} (rule v${result.ruleVersion})`,
    metadata: {
      basePoints: result.breakdown.basePoints,
      tierMultiplier: result.breakdown.tierMultiplier,
      campaignMultiplier: result.breakdown.campaignMultiplier,
    },
  };
}
