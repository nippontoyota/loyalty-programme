import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { ingestTopServDirectory } from '../ingest';
import { loadSheetRows, rowToObject } from '../load-sheet';
import { writeConsolidatedOutput } from '../write-output';

const FIXTURE_DIR = path.join(__dirname, '..', '..', '..', '..', 'test', 'fixtures', 'co01b');

describe('ingestTopServDirectory — real fixtures, one branch folder', () => {
  const result = ingestTopServDirectory({ inputDir: FIXTURE_DIR, dealerCode: 'GR034', branchCode: 'CO01B' });

  it('classifies and parses all 6 sample files with no failures', () => {
    expect(result.files.length).toBe(6);
    expect(result.files.every((f) => f.error === null)).toBe(true);
  });

  it('consolidates to the same totals proven per-shape in the individual parser tests', () => {
    expect(result.financialReport.length).toBe(1242);
    expect(result.costAndSale.length).toBe(144 + 1004);
    expect(result.serInfo.length).toBe(548 + 3029);
    expect(result.amc.length).toBe(10);
  });

  it('fills in dealer/branch for the shapes/variants that lack their own columns (GS ser-info, GS/BP cost-and-sale)', () => {
    expect(result.serInfo.every((r) => r.dealerCode === 'GR034' && r.branchCode === 'CO01B')).toBe(true);
    expect(result.costAndSale.every((r) => r.dealerCode === 'GR034' && r.branchCode === 'CO01B')).toBe(true);
  });

  it('tags every consolidated record with which file it came from', () => {
    const serInfoFiles = new Set(result.serInfo.map((r) => r.sourceFile));
    expect(serInfoFiles).toEqual(new Set(['ser-info-report-bp.xlsx', 'ser-info-report-gs.xlsx']));
  });
});

describe('ingestTopServDirectory — wrong-branch folder is caught, not silently mixed in', () => {
  it('fails that one file rather than silently accepting mismatched data', () => {
    const result = ingestTopServDirectory({ inputDir: FIXTURE_DIR, dealerCode: 'GR034', branchCode: 'WRONGBRANCH' });
    // Financial report and AMC carry their own Branch Code and will
    // disagree with "WRONGBRANCH" — those files must be reported as
    // failed, not silently included with the wrong branch stamped on.
    const failed = result.files.filter((f) => f.error !== null).map((f) => f.fileName);
    expect(failed).toContain('ssrv246-financial-report.csv');
    expect(failed).toContain('amc-co01b.xls');
    expect(result.financialReport.length).toBe(0);
    expect(result.amc.length).toBe(0);
  });
});

describe('writeConsolidatedOutput — round-trips through real CSV output', () => {
  const result = ingestTopServDirectory({ inputDir: FIXTURE_DIR, dealerCode: 'GR034', branchCode: 'CO01B' });
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'topserv-ingest-test-'));
  const written = writeConsolidatedOutput(result, outDir);

  it('writes exactly the 4 expected CSVs', () => {
    const names = written.map((f) => path.basename(f)).sort();
    expect(names).toEqual([
      'amc-report.csv',
      'cost-and-sale-report.csv',
      'financial-report.csv',
      'ser-info-report.csv',
    ]);
  });

  it('financial-report.csv row count matches the in-memory record count and survives round-trip', () => {
    const filePath = path.join(outDir, 'financial-report.csv');
    const { header, rows } = loadSheetRows(filePath);
    expect(rows.length).toBe(result.financialReport.length);

    const firstRow = rowToObject(header, rows[0]);
    expect(firstRow.invoiceKeyRaw).toBe('ASA26-00713');
    expect(firstRow.invoiceKeyNormalized).toBe('ASA2600713');
    expect(firstRow.dealerCode).toBe('GR034');
  });

  it('cost-and-sale-report.csv reflects the deduped count, not the raw row count', () => {
    const { rows } = loadSheetRows(path.join(outDir, 'cost-and-sale-report.csv'));
    expect(rows.length).toBe(144 + 1004);
  });
});
