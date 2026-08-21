import { describe, expect, it } from 'vitest';
import { computePeriodWindow, computeTierSnapshot, type LoyaltyTier } from '../tier';

const tiers: LoyaltyTier[] = [
  { id: 'silver', name: 'Silver', sortOrder: 1, annualSpendThreshold: 15000, multiplier: 1.0, active: true },
  { id: 'gold', name: 'Gold', sortOrder: 2, annualSpendThreshold: 30000, multiplier: 1.5, active: true },
  { id: 'platinum', name: 'Platinum', sortOrder: 3, annualSpendThreshold: 60000, multiplier: 2.0, active: true },
];

describe('computeTierSnapshot — boundary conditions (brief section 41)', () => {
  it('14999 -> below Silver (no current tier, multiplier 1.0)', () => {
    const snap = computeTierSnapshot(14999, tiers);
    expect(snap.currentTier).toBeNull();
    expect(snap.multiplier).toBe(1.0);
    expect(snap.nextTier?.name).toBe('Silver');
    expect(snap.amountRemainingToNextTier).toBe(1);
  });

  it('15000 -> Silver exactly', () => {
    const snap = computeTierSnapshot(15000, tiers);
    expect(snap.currentTier?.name).toBe('Silver');
    expect(snap.multiplier).toBe(1.0);
    expect(snap.nextTier?.name).toBe('Gold');
  });

  it('29999 -> still Silver, not Gold', () => {
    const snap = computeTierSnapshot(29999, tiers);
    expect(snap.currentTier?.name).toBe('Silver');
  });

  it('30000 -> Gold exactly', () => {
    const snap = computeTierSnapshot(30000, tiers);
    expect(snap.currentTier?.name).toBe('Gold');
    expect(snap.multiplier).toBe(1.5);
    expect(snap.nextTier?.name).toBe('Platinum');
  });

  it('60000 -> Platinum exactly, no next tier', () => {
    const snap = computeTierSnapshot(60000, tiers);
    expect(snap.currentTier?.name).toBe('Platinum');
    expect(snap.multiplier).toBe(2.0);
    expect(snap.nextTier).toBeNull();
    expect(snap.amountRemainingToNextTier).toBeNull();
  });

  it('42500 -> Gold, ₹17500 remaining to Platinum (brief section 9 example)', () => {
    const snap = computeTierSnapshot(42500, tiers);
    expect(snap.currentTier?.name).toBe('Gold');
    expect(snap.nextTier?.name).toBe('Platinum');
    expect(snap.amountRemainingToNextTier).toBe(17500);
  });

  it('ignores inactive tiers', () => {
    const withInactiveGold = tiers.map((t) => (t.name === 'Gold' ? { ...t, active: false } : t));
    const snap = computeTierSnapshot(35000, withInactiveGold);
    expect(snap.currentTier?.name).toBe('Silver');
    expect(snap.nextTier?.name).toBe('Platinum');
  });
});

describe('computePeriodWindow', () => {
  const now = new Date('2026-08-13T10:00:00Z');

  it('calendar_year: Jan 1 of current year to now', () => {
    const { from, to } = computePeriodWindow('calendar_year', now);
    expect(from.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(to).toBe(now);
  });

  it('rolling_12_months: exactly 12 months back to now', () => {
    const { from, to } = computePeriodWindow('rolling_12_months', now);
    expect(from.toISOString()).toBe('2025-08-13T10:00:00.000Z');
    expect(to).toBe(now);
  });

  it('anniversary_year: uses most recent anniversary of anchorDate on/before now', () => {
    const anchor = new Date('2024-03-05T00:00:00Z');
    const { from } = computePeriodWindow('anniversary_year', now, anchor);
    expect(from.toISOString()).toBe('2026-03-05T00:00:00.000Z');
  });

  it('anniversary_year: falls back to last year\'s anniversary if this year\'s hasn\'t happened yet', () => {
    const anchor = new Date('2024-12-25T00:00:00Z');
    const { from } = computePeriodWindow('anniversary_year', now, anchor);
    expect(from.toISOString()).toBe('2025-12-25T00:00:00.000Z');
  });

  it('anniversary_year throws without an anchorDate', () => {
    expect(() => computePeriodWindow('anniversary_year', now)).toThrow();
  });
});
