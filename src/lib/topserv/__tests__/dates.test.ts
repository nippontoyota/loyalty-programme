import { describe, expect, it } from 'vitest';
import { sniffDate } from '../dates';

describe('sniffDate', () => {
  it('parses ISO YYYY-MM-DD', () => {
    const r = sniffDate('2026-08-01');
    expect(r.status).toBe('parsed');
    expect(r.isoDate).toBe('2026-08-01');
    expect(r.format).toBe('YYYY-MM-DD');
  });

  it('resolves unambiguous MM/DD/YYYY (second component > 12)', () => {
    const r = sniffDate('07/31/2026');
    expect(r.status).toBe('parsed');
    expect(r.isoDate).toBe('2026-07-31');
    expect(r.format).toBe('MM/DD/YYYY');
  });

  it('resolves unambiguous DD/MM/YYYY (first component > 12)', () => {
    const r = sniffDate('31/07/2026');
    expect(r.status).toBe('parsed');
    expect(r.isoDate).toBe('2026-07-31');
    expect(r.format).toBe('DD/MM/YYYY');
  });

  it('flags a genuinely ambiguous D/M/YYYY value instead of guessing', () => {
    const r = sniffDate('01/08/2026');
    expect(r.status).toBe('ambiguous');
    expect(r.isoDate).toBeNull();
    expect(r.ambiguousCandidates).toEqual(['2026-01-08', '2026-08-01']);
  });

  it('resolves a value where both readings agree (day === month)', () => {
    const r = sniffDate('8/8/26');
    expect(r.status).toBe('parsed');
    expect(r.isoDate).toBe('2026-08-08');
  });

  it('assumes 2000+ for 2-digit years', () => {
    const r = sniffDate('12/8/26');
    // 12 can't be a day-of-month... wait 12 can be a day. Both readings valid -> ambiguous.
    expect(r.status).toBe('ambiguous');
    expect(r.ambiguousCandidates).toEqual(['2026-12-08', '2026-08-12']);
  });

  it('flags an impossible date (both components > 12) as unparseable', () => {
    const r = sniffDate('13/13/2026');
    expect(r.status).toBe('unparseable');
  });

  it('flags a non-date string as unparseable', () => {
    const r = sniffDate('not a date');
    expect(r.status).toBe('unparseable');
  });

  it('treats null/empty as missing, not unparseable', () => {
    expect(sniffDate(null).status).toBe('missing');
    expect(sniffDate(undefined).status).toBe('missing');
    expect(sniffDate('').status).toBe('missing');
    expect(sniffDate('   ').status).toBe('missing');
  });

  it('ignores a trailing time-of-day component', () => {
    const r = sniffDate('07/27/2026 00:00');
    expect(r.status).toBe('parsed');
    expect(r.isoDate).toBe('2026-07-27');

    const r2 = sniffDate('1/8/26 12:19');
    expect(r2.status).toBe('ambiguous');
  });

  it('rejects a calendar-invalid day for the given month on both readings', () => {
    // Neither Feb-30 nor 30th-of-month-2 exists.
    const r = sniffDate('30/02/2026');
    expect(r.status).toBe('unparseable');
  });
});
