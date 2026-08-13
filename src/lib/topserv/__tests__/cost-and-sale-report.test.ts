import * as os from 'os';
import * as path from 'path';
import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { parseCostAndSaleReport } from '../cost-and-sale-report';
import { TopServParseError } from '../types';
import { FIXTURES } from './fixtures';

function writeTempWorkbook(rows: (string | number | null)[][]): string {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const filePath = path.join(os.tmpdir(), `cost-and-sale-synthetic-${Date.now()}-${Math.random().toString(36).slice(2)}.xlsx`);
  XLSX.writeFile(wb, filePath);
  return filePath;
}

const HEADER = [
  'Dealer Code', 'Branch Code', 'OpenJobDate', 'JobOrder No', 'VehRegNo', 'VinNo',
  'Part Cost', 'Part Sale', 'Part Tax', 'Oil Cost', 'Oil Sale', 'Oil Tax', 'MaterialCost',
  'Labour Cost', 'Labour Sale', 'Pnt Mat Cost', 'Pnt Mat Sale', 'Outside Cost', 'Labour Tax',
  'Outside Sale', 'Out Labour Tax', 'Total Cost', 'Total Sale', 'Invoice Doc No.',
  'Invoice Doc Date', 'Part Supply Doc. No.', 'Part Supply Doc  Date', 'Opened SA Cd',
  'Edit SA Cd', 'Close SA Cd', 'Open SA Name', 'Edit SA Name', 'Close SA Name',
  'Brand(Toyota/Grey)', 'Cess Lbr_tax', 'Cess part_tax',
];

function row(overrides: Record<string, string | number | null>): (string | number | null)[] {
  const base: Record<string, string | number | null> = Object.fromEntries(HEADER.map((h) => [h, null]));
  Object.assign(base, overrides);
  return HEADER.map((h) => base[h]);
}

describe('parseCostAndSaleReport — real fixtures (BP + GS)', () => {
  it('BP: dedups to one record per invoice, matching the true unique-invoice count', () => {
    const records = parseCostAndSaleReport(FIXTURES.costAndSaleBp);
    expect(records.length).toBe(144);
    const uniqueKeys = new Set(records.map((r) => r.invoiceKey.normalized));
    expect(uniqueKeys.size).toBe(records.length);
  });

  it('GS: dedups to one record per invoice, matching the true unique-invoice count', () => {
    const records = parseCostAndSaleReport(FIXTURES.costAndSaleGs);
    expect(records.length).toBe(1004);
    const uniqueKeys = new Set(records.map((r) => r.invoiceKey.normalized));
    expect(uniqueKeys.size).toBe(records.length);
  });

  it('BP: keeps the non-null-Total-Sale row for a 2-row duplicate group', () => {
    const records = parseCostAndSaleReport(FIXTURES.costAndSaleBp);
    const rec = records.find((r) => r.invoiceKey.raw === 'TXA26-10465');
    expect(rec).toBeDefined();
    expect(rec!.amounts['Total Sale']).toBe(4563);
  });

  it('BP: resolves a >2-row duplicate group (5 rows, one non-null) correctly', () => {
    const records = parseCostAndSaleReport(FIXTURES.costAndSaleBp);
    const rec = records.find((r) => r.invoiceKey.raw === 'TXA26-10965');
    expect(rec).toBeDefined();
    expect(rec!.amounts['Total Sale']).toBe(43470.44);
  });

  it('GS: keeps the non-null-Total-Sale row for a duplicate group', () => {
    const records = parseCostAndSaleReport(FIXTURES.costAndSaleGs);
    const rec = records.find((r) => r.invoiceKey.raw === 'TXA26-10497');
    expect(rec).toBeDefined();
    expect(rec!.amounts['Total Sale']).toBe(8772.48);
  });

  it('never produces a customer identifier or AMC flag — this shape has neither column', () => {
    const records = parseCostAndSaleReport(FIXTURES.costAndSaleBp);
    expect(records.every((r) => r.customerId === null)).toBe(true);
    expect(records.every((r) => r.amcFlag === null)).toBe(true);
  });
});

describe('parseCostAndSaleReport — dedup failure modes (synthetic fixtures)', () => {
  it('throws instead of silently picking a row when a duplicate group has two non-null Total Sale rows', () => {
    const filePath = writeTempWorkbook([
      HEADER,
      row({ 'Invoice Doc No.': 'ZZZ99-00001', 'Total Sale': 100, 'Part Supply Doc. No.': 'A1' }),
      row({ 'Invoice Doc No.': 'ZZZ99-00001', 'Total Sale': 200, 'Part Supply Doc. No.': 'A2' }),
    ]);
    expect(() => parseCostAndSaleReport(filePath)).toThrow(TopServParseError);
  });

  it('throws instead of silently returning zero when a duplicate group has zero non-null Total Sale rows', () => {
    const filePath = writeTempWorkbook([
      HEADER,
      row({ 'Invoice Doc No.': 'ZZZ99-00002', 'Total Sale': null, 'Part Supply Doc. No.': 'A1' }),
      row({ 'Invoice Doc No.': 'ZZZ99-00002', 'Total Sale': null, 'Part Supply Doc. No.': 'A2' }),
    ]);
    expect(() => parseCostAndSaleReport(filePath)).toThrow(TopServParseError);
  });

  it('selects by content, not position: picks the non-null row even when it is NOT first (every real duplicate group in the fixtures happens to have the non-null row first, so this must be proven synthetically)', () => {
    const filePath = writeTempWorkbook([
      HEADER,
      row({ 'Invoice Doc No.': 'ZZZ99-00004', 'Total Sale': null, 'Part Supply Doc. No.': 'A1' }),
      row({ 'Invoice Doc No.': 'ZZZ99-00004', 'Total Sale': 777, 'Part Supply Doc. No.': 'A2' }),
    ]);
    const records = parseCostAndSaleReport(filePath);
    expect(records.length).toBe(1);
    expect(records[0].amounts['Total Sale']).toBe(777);
  });

  it('passes through a genuinely non-duplicated invoice unchanged', () => {
    const filePath = writeTempWorkbook([
      HEADER,
      row({ 'Invoice Doc No.': 'ZZZ99-00003', 'Total Sale': 500, 'Part Supply Doc. No.': 'A1' }),
    ]);
    const records = parseCostAndSaleReport(filePath);
    expect(records.length).toBe(1);
    expect(records[0].amounts['Total Sale']).toBe(500);
  });
});
