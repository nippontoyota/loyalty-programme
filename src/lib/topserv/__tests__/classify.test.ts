import { describe, expect, it } from 'vitest';
import { classifyTopServFile } from '../classify';
import { TopServParseError } from '../types';
import { peekHeader } from '../load-sheet';
import { FIXTURES } from './fixtures';

describe('classifyTopServFile — real fixture headers', () => {
  it('classifies the financial report CSV', () => {
    expect(classifyTopServFile(peekHeader(FIXTURES.financialReport))).toBe('ssrv246_financial_report');
  });

  it('classifies both Cost and Sale Report variants', () => {
    expect(classifyTopServFile(peekHeader(FIXTURES.costAndSaleBp))).toBe('cost_and_sale_report');
    expect(classifyTopServFile(peekHeader(FIXTURES.costAndSaleGs))).toBe('cost_and_sale_report');
  });

  it('classifies both Ser Info Report variants (BP and GS, despite different column sets)', () => {
    expect(classifyTopServFile(peekHeader(FIXTURES.serInfoBp))).toBe('ser_info_report');
    expect(classifyTopServFile(peekHeader(FIXTURES.serInfoGs))).toBe('ser_info_report');
  });

  it('classifies the AMC report', () => {
    expect(classifyTopServFile(peekHeader(FIXTURES.amc))).toBe('amc_report');
  });
});

describe('classifyTopServFile — failure modes', () => {
  it('fails loudly on a header matching none of the known shapes', () => {
    expect(() => classifyTopServFile(['Some Column', 'Another Column'])).toThrow(TopServParseError);
  });

  it('fails loudly rather than guessing when a header matches more than one shape', () => {
    expect(() =>
      classifyTopServFile([
        'Invoice No', 'Bill Amt Before Tax', 'Total Invoice Amt Before Round Off', // financial report
        'Invoice Doc No.', 'Part Supply Doc. No.', 'Total Sale', // cost and sale
      ])
    ).toThrow(TopServParseError);
  });
});
