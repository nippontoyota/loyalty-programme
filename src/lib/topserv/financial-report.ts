// Shape 1: SSRV246_FinancialReport*.csv — ~1 row per invoice. Invoice No
// is a clean unique key (verified against the sample: 1242 rows, 1242
// distinct Invoice No values — no dedup needed for this shape).
//
// occurredAt is sourced from "Invoice Date" (this is an invoice-level
// financial record). "Job Open Date" is preserved in `raw` alongside
// everything else, unparsed as a second date, for callers that want it.

import { parseAmount, parseYesNoFlag } from './amounts';
import { sniffDate } from './dates';
import { normalizeDocKey } from './keys';
import { loadSheetRows, requireColumns, rowToObject } from './load-sheet';
import type { NormalizedTopServRecord } from './types';

const REQUIRED_COLUMNS = [
  'Dealer Code',
  'Branch Code',
  'Vin No',
  'Reg No',
  'Cust Code',
  'Cust Name',
  'Job Order No',
  'Job Open Date',
  'Invoice No',
  'Invoice Date',
  'AMC Flag',
];

const AMOUNT_COLUMNS = [
  'Part Sale Amt',
  'Part Tax Amt',
  'Oil Sale Amt',
  'Oil Tax Amt',
  'Mat Sale Amt',
  'Mat Tax Amt',
  'Pnt Sale Amt',
  'Pnt Tax Amt',
  'OS Sale Amt',
  'OS Tax Amt',
  'Labour Amt',
  'Labour Tax',
  'Bill Amt Before Tax',
  'Total Tax',
  'Total Discount',
  'Total Invoice Amt Before Round Off',
  'Round Off Amt',
  'GST Benefit U/S 171(Labour)',
  'GST Benefit U/S 171(Parts)',
  'Total GST Benefit U/S 171',
  'Cess Amt',
];

export function parseFinancialReport(filePath: string): NormalizedTopServRecord[] {
  const { header, rows } = loadSheetRows(filePath);
  requireColumns(header, REQUIRED_COLUMNS);

  return rows.map((row) => {
    const r = rowToObject(header, row);

    const amounts: Record<string, number | null> = {};
    for (const col of AMOUNT_COLUMNS) amounts[col] = parseAmount(r[col]);

    return {
      sourceShape: 'ssrv246_financial_report',
      sourceVariant: null,
      dealerCode: r['Dealer Code'],
      branchCode: r['Branch Code'],
      customerId: r['Cust Code'],
      customerName: r['Cust Name'],
      vehicleVin: r['Vin No'],
      vehicleRegNo: r['Reg No'],
      invoiceKey: normalizeDocKey(r['Invoice No']),
      jobOrderKey: normalizeDocKey(r['Job Order No']),
      occurredAt: sniffDate(r['Invoice Date']),
      amcFlag: parseYesNoFlag(r['AMC Flag']),
      amounts,
      raw: r,
    };
  });
}
