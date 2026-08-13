// Shape 3: Ser_Info_Report_CO01B_BP.xlsx / _GS.xlsx — line-item grain, one
// row per job code within a job order, not invoice-level. Multiple rows
// sharing the same Job Order No. is expected here (not a dedup bug like
// shape 2).
//
// BP and GS have DIFFERENT COLUMN SETS even though they're the same
// report for the same branch/day range: BP carries Dlr_Cd/Brc_cd and
// EST_AMT/FINAL_INV_AMT (no time-split columns); GS carries separate
// Job Open Time / Job Close Time / Invoice Time columns and no
// dealer/branch code or amount columns at all. Verified against both
// sample files. The variant is detected from these signature columns and
// parsing fails loudly (throws) if a header matches neither known shape —
// it does not guess or fall back to one variant's layout.
//
// occurredAt is sourced from "Job Open Date" — the column called out as
// containing mixed string formats within the same column. See dates.ts:
// this sniffer resolves each value independently and flags (does not
// guess) anything ambiguous. In the GS sample, ~90% of Job Open Date
// values come back ambiguous under this rule (2-digit-year values where
// neither component exceeds 12) — that's a real data-quality fact about
// this export, not a bug in the sniffer, and needs its own resolution
// decision before it can feed a transactions table.

import { parseAmount, parseYesNoFlag } from './amounts';
import { sniffDate } from './dates';
import { normalizeDocKey } from './keys';
import { loadSheetRows, requireColumns, rowToObject } from './load-sheet';
import { TopServParseError, type NormalizedTopServRecord, type SerInfoVariant } from './types';

const BP_SIGNATURE = ['EST_AMT', 'Dlr_Cd'];
const GS_SIGNATURE = ['Job Open Time', 'Invoice Time'];

const REQUIRED_COMMON_COLUMNS = [
  'Vin no',
  'Reg no',
  'Customer id',
  'Customer Name',
  'Job Order No',
  'Job Open Date',
  'Tax Invoice No.',
  'AMC Flag',
];

// Only extracted when present in the header — BP has both, GS has
// neither.
const AMOUNT_CANDIDATE_COLUMNS = ['EST_AMT', 'FINAL_INV_AMT'];

export function detectSerInfoVariant(header: string[]): SerInfoVariant {
  const hasBp = BP_SIGNATURE.every((c) => header.includes(c));
  const hasGs = GS_SIGNATURE.every((c) => header.includes(c));
  if (hasBp && !hasGs) return 'BP';
  if (hasGs && !hasBp) return 'GS';
  throw new TopServParseError(
    `Ser Info Report header matches neither known variant. ` +
      `BP signature [${BP_SIGNATURE.join(', ')}] present: ${hasBp}. ` +
      `GS signature [${GS_SIGNATURE.join(', ')}] present: ${hasGs}. ` +
      `This is a new/unknown shape — refusing to guess. Header: ${header.join(', ')}`
  );
}

export function parseSerInfoReport(filePath: string): NormalizedTopServRecord[] {
  const { header, rows } = loadSheetRows(filePath);
  const variant = detectSerInfoVariant(header);
  requireColumns(header, REQUIRED_COMMON_COLUMNS);

  const amountColumns = AMOUNT_CANDIDATE_COLUMNS.filter((c) => header.includes(c));

  return rows.map((row) => {
    const r = rowToObject(header, row);

    const amounts: Record<string, number | null> = {};
    for (const col of amountColumns) amounts[col] = parseAmount(r[col]);

    return {
      sourceShape: 'ser_info_report',
      sourceVariant: variant,
      dealerCode: r['Dlr_Cd'] ?? null,
      branchCode: r['Brc_cd'] ?? null,
      customerId: r['Customer id'],
      customerName: r['Customer Name'],
      vehicleVin: r['Vin no'],
      vehicleRegNo: r['Reg no'],
      invoiceKey: normalizeDocKey(r['Tax Invoice No.']),
      jobOrderKey: normalizeDocKey(r['Job Order No']),
      occurredAt: sniffDate(r['Job Open Date']),
      amcFlag: parseYesNoFlag(r['AMC Flag']),
      amounts,
      raw: r,
    };
  });
}
