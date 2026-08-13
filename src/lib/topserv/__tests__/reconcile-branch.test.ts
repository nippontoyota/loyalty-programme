import { describe, expect, it } from 'vitest';
import { reconcileAmcDealerBranch, reconcileDealerBranch } from '../reconcile-branch';
import { TopServParseError } from '../types';

describe('reconcileDealerBranch', () => {
  it('fills in dealer/branch when the record has none (e.g. Ser Info GS variant)', () => {
    const records = [{ dealerCode: null, branchCode: null, x: 1 }];
    const out = reconcileDealerBranch(records, 'GR034', 'CO01B', 'ser-info-gs.xlsx');
    expect(out[0].dealerCode).toBe('GR034');
    expect(out[0].branchCode).toBe('CO01B');
    expect(out[0].x).toBe(1);
  });

  it('leaves a matching value alone (case-insensitive)', () => {
    const records = [{ dealerCode: 'gr034', branchCode: 'CO01B', x: 1 }];
    const out = reconcileDealerBranch(records, 'GR034', 'CO01B', 'financial-report.csv');
    expect(out[0].dealerCode).toBe('GR034');
  });

  it('throws when the row disagrees with the expected branch — wrong file in wrong folder', () => {
    const records = [{ dealerCode: 'GR034', branchCode: 'CO02X', x: 1 }];
    expect(() => reconcileDealerBranch(records, 'GR034', 'CO01B', 'cost-and-sale.xlsx')).toThrow(TopServParseError);
  });

  it('throws when the row disagrees with the expected dealer', () => {
    const records = [{ dealerCode: 'GR999', branchCode: 'CO01B', x: 1 }];
    expect(() => reconcileDealerBranch(records, 'GR034', 'CO01B', 'financial-report.csv')).toThrow(TopServParseError);
  });
});

describe('reconcileAmcDealerBranch', () => {
  it('fills and validates the AMC-specific field names', () => {
    const records = [{ dealerGroupCode: null, dealerBranchCode: 'CO01B', x: 1 }];
    const out = reconcileAmcDealerBranch(records, 'GR034', 'CO01B', 'amc.xls');
    expect(out[0].dealerGroupCode).toBe('GR034');
  });

  it('throws on a branch mismatch', () => {
    const records = [{ dealerGroupCode: 'GR034', dealerBranchCode: 'WRONG', x: 1 }];
    expect(() => reconcileAmcDealerBranch(records, 'GR034', 'CO01B', 'amc.xls')).toThrow(TopServParseError);
  });
});
