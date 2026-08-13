import { describe, expect, it } from 'vitest';
import { detectSerInfoVariant, parseSerInfoReport } from '../ser-info-report';
import { parseCostAndSaleReport } from '../cost-and-sale-report';
import { TopServParseError } from '../types';
import { FIXTURES } from './fixtures';

describe('detectSerInfoVariant', () => {
  it('detects BP from its signature columns', () => {
    expect(detectSerInfoVariant(['EST_AMT', 'Dlr_Cd', 'Job Order No'])).toBe('BP');
  });

  it('detects GS from its signature columns', () => {
    expect(detectSerInfoVariant(['Job Open Time', 'Invoice Time', 'Job Order No'])).toBe('GS');
  });

  it('fails loudly on a header matching neither known shape', () => {
    expect(() => detectSerInfoVariant(['Job Order No', 'Some New Column'])).toThrow(TopServParseError);
  });

  it('fails loudly rather than guessing when both signatures are present', () => {
    expect(() =>
      detectSerInfoVariant(['EST_AMT', 'Dlr_Cd', 'Job Open Time', 'Invoice Time'])
    ).toThrow(TopServParseError);
  });
});

describe('parseSerInfoReport — BP variant (real fixture)', () => {
  const records = parseSerInfoReport(FIXTURES.serInfoBp);

  it('parses one record per line item (not deduped to job-order grain)', () => {
    expect(records.length).toBe(548);
    expect(records.every((r) => r.sourceVariant === 'BP')).toBe(true);
  });

  it('multiple line items legitimately share the same Job Order No', () => {
    const counts = new Map<string, number>();
    for (const r of records) {
      const k = r.jobOrderKey.normalized!;
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    expect([...counts.values()].some((c) => c > 1)).toBe(true);
  });

  it('normalizes an unhyphenated job order / invoice key', () => {
    const first = records[0];
    expect(first.jobOrderKey.raw).toBe('BPJ2604630');
    expect(first.jobOrderKey.normalized).toBe('BPJ2604630');
    expect(first.invoiceKey.raw).toBe('TXA2610453');
  });

  it('extracts BP-only amount columns (EST_AMT / FINAL_INV_AMT)', () => {
    const first = records[0];
    expect(first.amounts['EST_AMT']).toBe(4617);
    expect(first.amounts['FINAL_INV_AMT']).toBe(4607);
  });

  it('carries dealer/branch code (BP has Dlr_Cd/Brc_cd; GS does not)', () => {
    expect(records[0].dealerCode).toBe('GR034');
    expect(records[0].branchCode).toBe('CO01B');
  });
});

describe('parseSerInfoReport — GS variant (real fixture)', () => {
  const records = parseSerInfoReport(FIXTURES.serInfoGs);

  it('parses one record per line item', () => {
    expect(records.length).toBe(3029);
    expect(records.every((r) => r.sourceVariant === 'GS')).toBe(true);
  });

  it('has no amount columns and no dealer/branch code — GS lacks EST_AMT/Dlr_Cd entirely', () => {
    expect(records.every((r) => Object.keys(r.amounts).length === 0)).toBe(true);
    expect(records.every((r) => r.dealerCode === null && r.branchCode === null)).toBe(true);
  });

  it('normalizes an unhyphenated job order / invoice key', () => {
    const first = records[0];
    expect(first.jobOrderKey.raw).toBe('GSJ2619085');
    expect(first.invoiceKey.raw).toBe('TXA2610441');
  });

  it('flags the large majority of Job Open Date values as ambiguous rather than guessing an order — a real property of this export, not a sniffer bug', () => {
    const ambiguous = records.filter((r) => r.occurredAt.status === 'ambiguous').length;
    const parsed = records.filter((r) => r.occurredAt.status === 'parsed').length;
    expect(ambiguous + parsed).toBe(records.length);
    // Verified against the raw file: 2715/3029 ambiguous, 314/3029 parsed.
    expect(ambiguous).toBeGreaterThan(records.length * 0.8);
    expect(parsed).toBeGreaterThan(0);
  });
});

describe('cross-file key normalization (files 1-2 hyphenated vs file 3 unhyphenated)', () => {
  it('the same invoice appears with different string shapes in cost-and-sale (GS) and ser-info (GS), and normalizes to the same key', () => {
    const costAndSale = parseCostAndSaleReport(FIXTURES.costAndSaleGs);
    const serInfo = parseSerInfoReport(FIXTURES.serInfoGs);

    const costAndSaleKeys = new Set(costAndSale.map((r) => r.invoiceKey.normalized));
    const overlap = serInfo.filter((r) => r.invoiceKey.normalized && costAndSaleKeys.has(r.invoiceKey.normalized));

    // Real overlap must exist between these two exports of the same branch.
    expect(overlap.length).toBeGreaterThan(0);

    // And at least one of those matches must actually differ in raw string
    // shape (hyphenated vs not) — proving normalization did real work,
    // not just matching two identical strings.
    const proofOfNormalization = overlap.some((serRec) => {
      const match = costAndSale.find((c) => c.invoiceKey.normalized === serRec.invoiceKey.normalized);
      return match !== undefined && match.invoiceKey.raw !== serRec.invoiceKey.raw;
    });
    expect(proofOfNormalization).toBe(true);
  });
});
