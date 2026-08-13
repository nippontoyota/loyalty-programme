import { describe, expect, it } from 'vitest';
import { normalizeDocKey } from '../keys';

describe('normalizeDocKey', () => {
  it('strips hyphens', () => {
    expect(normalizeDocKey('TXA26-10455').normalized).toBe('TXA2610455');
  });

  it('leaves an already-unhyphenated key unchanged apart from case', () => {
    expect(normalizeDocKey('TXA2610441').normalized).toBe('TXA2610441');
  });

  it('makes the hyphenated and unhyphenated forms of the same number match', () => {
    const fromCostAndSale = normalizeDocKey('GSJ26-19215');
    const fromSerInfo = normalizeDocKey('GSJ2619215');
    expect(fromCostAndSale.normalized).toBe(fromSerInfo.normalized);
  });

  it('is case-insensitive', () => {
    expect(normalizeDocKey('txa26-10455').normalized).toBe('TXA2610455');
  });

  it('preserves the original raw value untouched', () => {
    expect(normalizeDocKey('  TXA26-10455  ').raw).toBe('TXA26-10455');
  });

  it('returns nulls for null/blank input', () => {
    expect(normalizeDocKey(null)).toEqual({ raw: null, normalized: null });
    expect(normalizeDocKey('')).toEqual({ raw: null, normalized: null });
    expect(normalizeDocKey('   ')).toEqual({ raw: null, normalized: null });
  });
});
