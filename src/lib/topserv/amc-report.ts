// Shape 4: AMC _ CO01B.xls — one row per AMC contract, not per visit or
// invoice. A completely different grain from shapes 1-3 and deliberately
// not run through the same ingestion path — see NormalizedAmcRecord.
//
// "No.of PM Services issued" / "...Pending" are NOT simple counts despite
// the name — sample values look like ", 50000, 60000" (a comma-led list
// of odometer readings, presumably one per PM service used). Kept as raw
// text only; not parsed as a number here.
//
// purchaseDate/expiryDate use the same value-by-value date sniffer as
// shapes 1-3 (see dates.ts).

import { parseAmount } from './amounts';
import { sniffDate } from './dates';
import { normalizeDocKey } from './keys';
import { loadSheetRows, requireColumns, rowToObject } from './load-sheet';
import type { NormalizedAmcRecord } from './types';

const REQUIRED_COLUMNS = [
  'Dealer Group Code',
  'Dealer Branch Code',
  'Customer Code',
  'Customer Name',
  'Vin No',
  'AMC Sale ID',
  'AMC Purchase Date',
  'Expiry Date',
];

const AMOUNT_COLUMNS = [
  'Total AMC Amount Paid by Customer (Without Tax)',
  'Total AMC Amount Utilized by Customer (Without Tax)',
];

export function parseAmcReport(filePath: string): NormalizedAmcRecord[] {
  const { header, rows } = loadSheetRows(filePath);
  requireColumns(header, REQUIRED_COLUMNS);

  return rows.map((row) => {
    const r = rowToObject(header, row);

    const amounts: Record<string, number | null> = {};
    for (const col of AMOUNT_COLUMNS) amounts[col] = parseAmount(r[col]);

    return {
      sourceShape: 'amc_report',
      dealerGroupCode: r['Dealer Group Code'],
      dealerBranchCode: r['Dealer Branch Code'],
      customerId: r['Customer Code'],
      customerName: r['Customer Name'],
      vehicleVin: r['Vin No'],
      amcContractId: normalizeDocKey(r['AMC Sale ID']),
      purchaseDate: sniffDate(r['AMC Purchase Date']),
      expiryDate: sniffDate(r['Expiry Date']),
      amounts,
      raw: r,
    };
  });
}
