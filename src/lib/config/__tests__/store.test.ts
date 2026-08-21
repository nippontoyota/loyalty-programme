import { describe, expect, it } from 'vitest';
import { ConfigStore } from '../store';
import { ConfigNotConfirmedError } from '../types';

function makeStore() {
  return new ConfigStore([
    {
      key: 'POINT_VALIDITY_MONTHS',
      value: 24,
      valueType: 'number',
      description: 'test',
      isConfirmed: true,
      updatedBy: null,
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      key: 'REDEMPTION_CONVERSION_RATE',
      value: null,
      valueType: 'number',
      description: 'test',
      isConfirmed: false,
      updatedBy: null,
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      key: 'LOYALTY_TIER_PERIOD',
      value: 'calendar_year',
      valueType: 'string',
      description: 'test',
      isConfirmed: false,
      updatedBy: null,
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ]);
}

describe('ConfigStore', () => {
  it('getWithDefault returns a value even when not confirmed, if set', () => {
    const store = makeStore();
    expect(store.getWithDefault('LOYALTY_TIER_PERIOD', 'string')).toBe('calendar_year');
  });

  it('requireConfirmed throws for an unset (null) value — redemption must stay blocked', () => {
    const store = makeStore();
    expect(() => store.requireConfirmed('REDEMPTION_CONVERSION_RATE', 'number')).toThrow(ConfigNotConfirmedError);
  });

  it('requireConfirmed returns the value when confirmed and set', () => {
    const store = makeStore();
    expect(store.requireConfirmed('POINT_VALIDITY_MONTHS', 'number')).toBe(24);
  });

  it('requireConfirmed throws for a set-but-unconfirmed value, even though getWithDefault would succeed', () => {
    const store = makeStore();
    expect(() => store.requireConfirmed('LOYALTY_TIER_PERIOD', 'string')).toThrow(ConfigNotConfirmedError);
    expect(store.getWithDefault('LOYALTY_TIER_PERIOD', 'string')).toBe('calendar_year');
  });

  it('throws on an unknown key rather than silently returning undefined', () => {
    const store = makeStore();
    expect(() => store.getWithDefault('NOT_A_REAL_KEY', 'string')).toThrow();
  });

  it('throws a type error when the requested type does not match the stored type', () => {
    const store = makeStore();
    expect(() => store.getWithDefault('POINT_VALIDITY_MONTHS', 'string')).toThrow();
  });
});
