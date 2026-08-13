// Cost and Sale Report always carries Dealer Code/Branch Code per row;
// Ser Info Report's GS variant carries neither (BP does); Financial
// Report and AMC always carry both. So the branch/dealer a record
// belongs to sometimes has to come from outside the file — the folder
// it was dropped in — rather than from its own columns.
//
// This fills in the caller-supplied dealer/branch code ONLY where a
// record's own column was null, and throws if a record's own column
// disagrees with what the caller says the folder is for (wrong file in
// wrong branch's folder is exactly the kind of mistake that should be
// loud, not silently overwritten).

import { TopServParseError } from './types';

function reconcileField(
  ownValue: string | null,
  expected: string,
  fieldLabel: string,
  sourceFile: string
): string {
  if (ownValue == null) return expected;
  if (ownValue.trim().toUpperCase() === expected.trim().toUpperCase()) return expected;
  throw new TopServParseError(
    `${sourceFile}: row's own ${fieldLabel} ("${ownValue}") does not match the expected ${fieldLabel} ` +
      `("${expected}") for this ingestion run. Wrong file in the wrong branch folder? Refusing to silently ` +
      `overwrite.`
  );
}

export function reconcileDealerBranch<
  T extends { dealerCode: string | null; branchCode: string | null }
>(records: T[], dealerCode: string, branchCode: string, sourceFile: string): T[] {
  return records.map((r) => ({
    ...r,
    dealerCode: reconcileField(r.dealerCode, dealerCode, 'Dealer Code', sourceFile),
    branchCode: reconcileField(r.branchCode, branchCode, 'Branch Code', sourceFile),
  }));
}

export function reconcileAmcDealerBranch<
  T extends { dealerGroupCode: string | null; dealerBranchCode: string | null }
>(records: T[], dealerCode: string, branchCode: string, sourceFile: string): T[] {
  return records.map((r) => ({
    ...r,
    dealerGroupCode: reconcileField(r.dealerGroupCode, dealerCode, 'Dealer Group Code', sourceFile),
    dealerBranchCode: reconcileField(r.dealerBranchCode, branchCode, 'Dealer Branch Code', sourceFile),
  }));
}
