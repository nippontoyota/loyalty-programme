import { describe, expect, it } from 'vitest';
import { allocatePoints, allocatePointsFifo, type PointsLot } from '../lots';

function makeLot(overrides: Partial<PointsLot>): PointsLot {
  return {
    id: 'lot-' + Math.random().toString(36).slice(2, 8),
    customerId: 'cust-1',
    issuedAt: '2026-01-01T00:00:00Z',
    expiresAt: '2028-01-01T00:00:00Z',
    originalPoints: 100,
    remainingPoints: 100,
    status: 'active',
    ...overrides,
  };
}

describe('allocatePointsFifo — earliest-expiring-first (brief section 11)', () => {
  it('consumes the earliest-expiring lot first even if issued later', () => {
    const lots = [
      makeLot({ id: 'B', issuedAt: '2026-02-15', expiresAt: '2028-02-15', remainingPoints: 250 }),
      makeLot({ id: 'A', issuedAt: '2026-01-01', expiresAt: '2028-01-01', remainingPoints: 100 }),
    ];
    const result = allocatePointsFifo(lots, 100);
    expect(result.allocations).toEqual([{ lotId: 'A', pointsConsumed: 100 }]);
    expect(result.shortfall).toBe(0);
  });

  it('spans multiple lots in expiry order when one lot is not enough', () => {
    const lots = [
      makeLot({ id: 'A', expiresAt: '2028-01-01', remainingPoints: 100 }),
      makeLot({ id: 'B', expiresAt: '2028-02-15', remainingPoints: 250 }),
    ];
    const result = allocatePointsFifo(lots, 150);
    expect(result.allocations).toEqual([
      { lotId: 'A', pointsConsumed: 100 },
      { lotId: 'B', pointsConsumed: 50 },
    ]);
    expect(result.shortfall).toBe(0);
  });

  it('reports a shortfall rather than over-allocating when balance is insufficient', () => {
    const lots = [makeLot({ id: 'A', remainingPoints: 50 })];
    const result = allocatePointsFifo(lots, 200);
    expect(result.allocations).toEqual([{ lotId: 'A', pointsConsumed: 50 }]);
    expect(result.shortfall).toBe(150);
  });

  it('ignores exhausted/expired/reversed lots and lots with zero remaining', () => {
    const lots = [
      makeLot({ id: 'expired', status: 'expired', remainingPoints: 0 }),
      makeLot({ id: 'exhausted', status: 'exhausted', remainingPoints: 0 }),
      makeLot({ id: 'zero-active', status: 'active', remainingPoints: 0 }),
      makeLot({ id: 'usable', status: 'active', remainingPoints: 30 }),
    ];
    const result = allocatePointsFifo(lots, 10);
    expect(result.allocations).toEqual([{ lotId: 'usable', pointsConsumed: 10 }]);
  });
});

describe('allocatePoints — method dispatch', () => {
  it('rejects an unsupported allocation method rather than silently defaulting', () => {
    expect(() => allocatePoints([makeLot({})], 10, 'LIFO')).toThrow(/Unsupported/);
  });
});
