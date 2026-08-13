import { describe, expect, it } from 'vitest';
import { parseFinancialReport } from '../financial-report';
import { FIXTURES } from './fixtures';

describe('parseFinancialReport (SSRV246 CSV)', () => {
  const records = parseFinancialReport(FIXTURES.financialReport);

  it('parses one record per row', () => {
    expect(records.length).toBe(1242);
  });

  it('confirms Invoice No is already a clean unique key — no dedup needed', () => {
    const uniqueKeys = new Set(records.map((r) => r.invoiceKey.normalized));
    expect(uniqueKeys.size).toBe(records.length);
  });

  it('normalizes the first row correctly and preserves both amount-shaped fields raw', () => {
    const first = records[0];
    expect(first.dealerCode).toBe('GR034');
    expect(first.branchCode).toBe('CO01B');
    // VIN format, not the literal value — avoids embedding a real
    // customer's VIN as a hardcoded string in source (this repo is public).
    expect(first.vehicleVin).toMatch(/^[A-Z0-9]{17}$/);
    expect(first.invoiceKey.raw).toBe('ASA26-00713');
    expect(first.invoiceKey.normalized).toBe('ASA2600713');
    expect(first.jobOrderKey.normalized).toBe('GSJ2619215');
    expect(first.amcFlag).toBe(true);
    expect(first.amounts['Total Invoice Amt Before Round Off']).toBe(0);
  });

  it('parses a non-zero invoice amount correctly (comma + padding stripped)', () => {
    const second = records[1];
    expect(second.invoiceKey.raw).toBe('ASA26-00723');
    expect(second.amounts['Total Invoice Amt Before Round Off']).toBe(6468.23);
    expect(second.amounts['Labour Amt']).toBe(2650);
  });

  it('every record has a resolvable Invoice Date (never missing/unparseable in this file)', () => {
    const bad = records.filter((r) => r.occurredAt.status === 'missing' || r.occurredAt.status === 'unparseable');
    expect(bad).toEqual([]);
  });

  it('flags the real day<=12 date ambiguity rather than silently picking DD/MM or MM/DD', () => {
    const ambiguous = records.filter((r) => r.occurredAt.status === 'ambiguous');
    // Day-of-month <=12 on ~12/31 of dates, so a large chunk is expected.
    expect(ambiguous.length).toBeGreaterThan(0);
    for (const r of ambiguous) {
      expect(r.occurredAt.ambiguousCandidates).not.toBeNull();
      expect(r.occurredAt.ambiguousCandidates!.length).toBe(2);
    }
  });

  it('has no customer/vehicle fields left unassigned for a populated row', () => {
    // Format checks, not literal values — avoids embedding a real
    // customer's name/reg-no as a hardcoded string in source (this repo
    // is public).
    const first = records[0];
    expect(first.customerId).toMatch(/^I\d+$/);
    expect(first.customerName).toBeTruthy();
    expect(first.vehicleRegNo).toMatch(/^[A-Z0-9]+$/);
  });
});
