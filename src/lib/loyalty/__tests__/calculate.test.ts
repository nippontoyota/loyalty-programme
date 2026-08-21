import { describe, expect, it } from 'vitest';
import { calculatePoints } from '../calculate';
import type { LoyaltyRule, Transaction } from '../types';

const baseRule: LoyaltyRule = {
  id: 'rule-1',
  eventType: 'service_billing',
  department: null,
  category: null,
  calculationType: 'rate',
  baseRate: 100,
  flatPoints: null,
  minAmount: null,
  maxAmount: null,
  defaultTierMultiplier: 1.0,
  defaultCampaignMultiplier: 1.0,
  version: 1,
  status: 'published',
  effectiveFrom: '2026-01-01T00:00:00Z',
  effectiveTo: null,
};

function makeTxn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'txn-1',
    customerId: 'cust-1',
    vehicleId: null,
    dealerId: 'dealer-1',
    department: 'counter',
    transactionType: 'service_billing',
    category: null,
    amount: 0,
    status: 'posted',
    occurredAt: '2026-08-13T10:00:00Z',
    ...overrides,
  };
}

describe('calculatePoints — base rate (brief section 41)', () => {
  it.each([
    [100, 1],
    [500, 5],
    [10000, 100],
    [10050, 100],
    [11800, 118],
  ])('₹%i -> %i points', (amount, expectedPoints) => {
    const result = calculatePoints(makeTxn({ amount }), [baseRule]);
    expect(result.eligible).toBe(true);
    expect(result.finalPoints).toBe(expectedPoints);
  });
});

describe('calculatePoints — tierMultiplierOverride (Phase 8 wiring)', () => {
  it('Gold (1.5x): base 100 -> 150', () => {
    const result = calculatePoints(makeTxn({ amount: 10000 }), [baseRule], { tierMultiplierOverride: 1.5 });
    expect(result.breakdown.basePoints).toBe(100);
    expect(result.finalPoints).toBe(150);
  });

  it('Platinum (2x): base 100 -> 200', () => {
    const result = calculatePoints(makeTxn({ amount: 10000 }), [baseRule], { tierMultiplierOverride: 2 });
    expect(result.finalPoints).toBe(200);
  });

  it('falls back to the rule default (1.0) when no override is given', () => {
    const result = calculatePoints(makeTxn({ amount: 10000 }), [baseRule]);
    expect(result.breakdown.tierMultiplier).toBe(1.0);
    expect(result.finalPoints).toBe(100);
  });
});
