import { describe, expect, it } from 'vitest';
import { evaluateRedemption, type RedemptionCategory } from '../redemption';

const tyre: RedemptionCategory = { name: 'Tyre', requiredPoints: 250, status: 'active' };
const tglossCombo: RedemptionCategory = { name: 'TGLOSS combo works', requiredPoints: 500, status: 'active' };

describe('evaluateRedemption — category cap (Loyalty_Redemption_Plan.xlsx)', () => {
  it('allows a request at or under the category cap when the balance covers it', () => {
    expect(evaluateRedemption(tyre, 250, 1000)).toEqual({ ok: true });
    expect(evaluateRedemption(tyre, 100, 1000)).toEqual({ ok: true });
  });

  it('rejects a request over the category cap even if the balance covers it', () => {
    const result = evaluateRedemption(tyre, 251, 1000);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/cap for this category is 250/);
  });

  it('respects the higher 500-point cap for combo categories', () => {
    expect(evaluateRedemption(tglossCombo, 500, 1000)).toEqual({ ok: true });
    const result = evaluateRedemption(tglossCombo, 501, 1000);
    expect(result.ok).toBe(false);
  });

  it('rejects a category that is not active', () => {
    const inactive: RedemptionCategory = { ...tyre, status: 'inactive' };
    const result = evaluateRedemption(inactive, 100, 1000);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/not currently available/);
  });

  it('rejects a request that exceeds the customer balance, even under the cap', () => {
    const result = evaluateRedemption(tyre, 200, 150);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.message).toMatch(/only has 150 available/);
  });

  it('has no minimum redemption floor — a small request under the cap and within balance is allowed', () => {
    expect(evaluateRedemption(tyre, 1, 1)).toEqual({ ok: true });
  });
});
