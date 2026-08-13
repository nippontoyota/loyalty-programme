import { describe, expect, it } from 'vitest';
import { parseAmount, parseYesNoFlag } from '../amounts';

describe('parseAmount', () => {
  it('parses padded zero amounts', () => {
    expect(parseAmount('            0.00')).toBe(0);
  });

  it('strips thousands separators and padding', () => {
    expect(parseAmount('        1,236.00')).toBe(1236);
    expect(parseAmount('        6,468.23')).toBe(6468.23);
  });

  it('treats blank/whitespace-only as null, not zero', () => {
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('   ')).toBeNull();
    expect(parseAmount(null)).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });

  it('treats a parenthesized amount as negative', () => {
    expect(parseAmount('(1,234.00)')).toBe(-1234);
  });

  it('passes through a numeric value unchanged', () => {
    expect(parseAmount(4563)).toBe(4563);
  });

  it('returns null for non-numeric garbage rather than NaN', () => {
    expect(parseAmount('N/A')).toBeNull();
  });
});

describe('parseYesNoFlag', () => {
  it('parses Y/N case-insensitively', () => {
    expect(parseYesNoFlag('Y')).toBe(true);
    expect(parseYesNoFlag('y')).toBe(true);
    expect(parseYesNoFlag('N')).toBe(false);
    expect(parseYesNoFlag('n')).toBe(false);
  });

  it('returns null for missing or unrecognized values', () => {
    expect(parseYesNoFlag(null)).toBeNull();
    expect(parseYesNoFlag(undefined)).toBeNull();
    expect(parseYesNoFlag('')).toBeNull();
    expect(parseYesNoFlag('maybe')).toBeNull();
  });
});
