// Shape 2: Cost_and_Sale_Report_BP.xlsx / _GS.xlsx — same schema in both
// variants. Both contain duplicate rows per Invoice Doc No. where the
// duplicate carries a second Part Supply Doc. No. against the same
// invoice, with every financial column null on the duplicate row(s).
// Verified against both sample files: every duplicated Invoice Doc No.
// group has exactly one row with a non-null Total Sale (groups can have
// more than 2 rows — one BP invoice had 5). We dedup by keeping that row,
// not by position — and fail loudly if a group doesn't match that
// assumption (zero, or more than one, non-null-Total-Sale row) rather
// than silently picking one.
//
// This shape carries no customer identifier or AMC flag column at all —
// only vehicle registration/VIN. Both `customerId` and `amcFlag` are
// always null here, not a parse failure.
//
// occurredAt is sourced from "Invoice Doc Date" (invoice-level, like
// shape 1). "OpenJobDate" and "Part Supply Doc  Date" are preserved in
// `raw`.

import { parseAmount } from './amounts';
import { sniffDate } from './dates';
import { normalizeDocKey } from './keys';
import { loadSheetRows, requireColumns, rowToObject } from './load-sheet';
import { TopServParseError, type NormalizedTopServRecord } from './types';

const REQUIRED_COLUMNS = [
  'Dealer Code',
  'Branch Code',
  'OpenJobDate',
  'JobOrder No',
  'VehRegNo',
  'VinNo',
  'Invoice Doc No.',
  'Invoice Doc Date',
  'Part Supply Doc. No.',
  'Total Sale',
];

const AMOUNT_COLUMNS = [
  'Part Cost',
  'Part Sale',
  'Part Tax',
  'Oil Cost',
  'Oil Sale',
  'Oil Tax',
  'MaterialCost',
  'Labour Cost',
  'Labour Sale',
  'Pnt Mat Cost',
  'Pnt Mat Sale',
  'Outside Cost',
  'Labour Tax',
  'Outside Sale',
  'Out Labour Tax',
  'Total Cost',
  'Total Sale',
  'Cess Lbr_tax',
  'Cess part_tax',
];

export function parseCostAndSaleReport(filePath: string): NormalizedTopServRecord[] {
  const { header, rows } = loadSheetRows(filePath);
  requireColumns(header, REQUIRED_COLUMNS);

  const invoiceIdx = header.indexOf('Invoice Doc No.');
  const totalSaleIdx = header.indexOf('Total Sale');

  const groups = new Map<string, (string | null)[][]>();
  for (const row of rows) {
    const invoiceNo = row[invoiceIdx];
    if (invoiceNo == null) {
      throw new TopServParseError(`Row missing "Invoice Doc No.": ${JSON.stringify(row)}`);
    }
    const key = invoiceNo.trim();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }

  const dedupedRows: (string | null)[][] = [];
  for (const [invoiceNo, groupRows] of groups) {
    if (groupRows.length === 1) {
      dedupedRows.push(groupRows[0]);
      continue;
    }
    const withSale = groupRows.filter((r) => parseAmount(r[totalSaleIdx]) != null);
    if (withSale.length !== 1) {
      throw new TopServParseError(
        `Invoice Doc No. "${invoiceNo}" has ${groupRows.length} duplicate rows but ` +
          `${withSale.length} of them have a non-null Total Sale (expected exactly 1). ` +
          `Dedup assumption violated — refusing to silently pick one.`
      );
    }
    dedupedRows.push(withSale[0]);
  }

  return dedupedRows.map((row) => {
    const r = rowToObject(header, row);

    const amounts: Record<string, number | null> = {};
    for (const col of AMOUNT_COLUMNS) amounts[col] = parseAmount(r[col]);

    return {
      sourceShape: 'cost_and_sale_report',
      sourceVariant: null,
      dealerCode: r['Dealer Code'],
      branchCode: r['Branch Code'],
      customerId: null,
      customerName: null,
      vehicleVin: r['VinNo'],
      vehicleRegNo: r['VehRegNo'],
      invoiceKey: normalizeDocKey(r['Invoice Doc No.']),
      jobOrderKey: normalizeDocKey(r['JobOrder No']),
      occurredAt: sniffDate(r['Invoice Doc Date']),
      amcFlag: null,
      amounts,
      raw: r,
    };
  });
}
