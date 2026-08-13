import { describe, expect, it } from 'vitest';
import { parseAmcReport } from '../amc-report';
import { FIXTURES } from './fixtures';

describe('parseAmcReport (AMC contracts — one row per contract, not per visit)', () => {
  const records = parseAmcReport(FIXTURES.amc);

  it('parses one record per contract', () => {
    expect(records.length).toBe(10);
  });

  it('normalizes the contract id (defensively — no hyphens observed in this file, but the same function is used)', () => {
    expect(records[0].amcContractId.raw).toBe('TAMC26039307');
    expect(records[0].amcContractId.normalized).toBe('TAMC26039307');
  });

  it('parses the paid/utilized amount columns', () => {
    expect(records[0].amounts['Total AMC Amount Paid by Customer (Without Tax)']).toBe(10599.75);
    expect(records[0].amounts['Total AMC Amount Utilized by Customer (Without Tax)']).toBe(8259.75);
  });

  it('resolves a purchase/expiry date pair where day === month unambiguously', () => {
    const rec = records.find((r) => r.amcContractId.raw === 'TAMC26040831');
    expect(rec).toBeDefined();
    expect(rec!.purchaseDate.status).toBe('parsed');
    expect(rec!.purchaseDate.isoDate).toBe('2026-08-08');
    expect(rec!.expiryDate.status).toBe('parsed');
    expect(rec!.expiryDate.isoDate).toBe('2028-08-08');
  });

  it('flags a genuinely ambiguous purchase date instead of guessing DD/MM vs MM/DD', () => {
    const rec = records.find((r) => r.amcContractId.raw === 'TAMC26039307');
    expect(rec).toBeDefined();
    expect(rec!.purchaseDate.status).toBe('ambiguous');
    expect(rec!.purchaseDate.ambiguousCandidates).toEqual(['2026-01-08', '2026-08-01']);
  });

  it('does not misparse the odometer-list columns as simple numbers', () => {
    // "No.of PM Services issued" holds a comma-led list like ", 50000, 60000",
    // not a count — must be preserved as raw text, not surfaced in `amounts`.
    expect(records[0].raw['No.of PM Services issued']).toContain(',');
    expect(records[0].amounts['No.of PM Services issued']).toBeUndefined();
  });
});
