// Nippon Toyota Loyalty Program — core calculation types.
//
// Kept deliberately narrow: this build covers earning only.
// Redemption, tier qualification, and campaign qualification are
// out of scope but the shapes below reserve space for them so later
// phases extend this file instead of restructuring it.

export type CalculationType = 'rate' | 'flat' | 'multiplier_only';

export type RuleStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'published'
  | 'retired';

export interface LoyaltyRule {
  id: string;
  eventType: string;
  department: 'counter' | 'utrust' | 'insurance' | null;
  category: string | null;
  calculationType: CalculationType;

  baseRate: number | null;       // e.g. 100 => ₹100 = 1 point
  flatPoints: number | null;

  minAmount: number | null;
  maxAmount: number | null;

  // Always present, always applied. Real tier/campaign qualification
  // logic does not exist yet — these are fixed at 1.0 until Phase 8
  // and the campaign phase are built. Do not remove this stage from
  // the pipeline even though it's a no-op today.
  defaultTierMultiplier: number;
  defaultCampaignMultiplier: number;

  version: number;
  status: RuleStatus;
  effectiveFrom: string | null;
  effectiveTo: string | null;
}

export interface Transaction {
  id: string;
  customerId: string;
  vehicleId: string | null;
  dealerId: string;
  department: 'counter' | 'utrust' | 'insurance';
  transactionType: string;
  category: string | null;
  amount: number;
  status: 'posted' | 'reversed' | 'cancelled' | 'refunded';
  occurredAt: string;
}

export type LedgerMovementType =
  | 'earning'
  | 'redemption'   // reserved, unused in this build
  | 'expiry'       // reserved, unused in this build
  | 'adjustment'
  | 'reversal';

export interface LedgerEntryMetadata {
  basePoints: number;
  tierMultiplier: number;
  campaignMultiplier: number;
}

export interface LedgerEntry {
  customerId: string;
  transactionId: string | null;
  movementType: LedgerMovementType;
  points: number;
  ruleId: string | null;
  ruleVersion: number | null;
  description: string;
  metadata?: LedgerEntryMetadata;
}

export interface CalculationResult {
  eligible: boolean;
  reason?: string;       // populated when not eligible or routed to exception
  finalPoints: number;
  breakdown: {
    basePoints: number;
    tierMultiplier: number;
    campaignMultiplier: number;
  };
  ruleId: string | null;
  ruleVersion: number | null;
}
