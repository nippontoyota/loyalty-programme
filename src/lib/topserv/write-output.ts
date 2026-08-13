import * as fs from 'fs';
import * as path from 'path';
import { toCsv } from './csv-writer';
import { amcCsvColumns, amountColumns, flattenAmcRecord, flattenTopServRecord, topServCsvColumns } from './flatten';
import type { IngestResult } from './ingest';

// Writes one CSV per non-empty shape into outputDir. Returns the paths
// actually written (a shape with zero records for this run produces no
// file, rather than an empty-but-headered one that's easy to mistake for
// "ran and found nothing wrong").
export function writeConsolidatedOutput(result: IngestResult, outputDir: string): string[] {
  fs.mkdirSync(outputDir, { recursive: true });
  const written: string[] = [];

  const topServShapes: [string, IngestResult['financialReport']][] = [
    ['financial-report', result.financialReport],
    ['cost-and-sale-report', result.costAndSale],
    ['ser-info-report', result.serInfo],
  ];

  for (const [name, records] of topServShapes) {
    if (records.length === 0) continue;
    const amountCols = amountColumns(records);
    const columns = topServCsvColumns(amountCols);
    const rows = records.map((r) => flattenTopServRecord(r, r.sourceFile));
    const filePath = path.join(outputDir, `${name}.csv`);
    fs.writeFileSync(filePath, toCsv(columns, rows), 'utf8');
    written.push(filePath);
  }

  if (result.amc.length > 0) {
    const amountCols = amountColumns(result.amc);
    const columns = amcCsvColumns(amountCols);
    const rows = result.amc.map((r) => flattenAmcRecord(r, r.sourceFile));
    const filePath = path.join(outputDir, 'amc-report.csv');
    fs.writeFileSync(filePath, toCsv(columns, rows), 'utf8');
    written.push(filePath);
  }

  return written;
}
