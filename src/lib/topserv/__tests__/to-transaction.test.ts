import { describe, expect, it } from 'vitest';
import { ConfigStore } from '../../config';
import { recordToTransactionInput } from '../to-transaction';
import type { NormalizedTopServRecord } from '../types';

function makeConfig(): ConfigStore {
  return new ConfigStore([
    {
      key: 'TOPSERV_FINANCIAL_REPORT_DEPARTMENT',
      value: 'counter',
      valueType: 'string',
      description: 'test',
      isConfirmed: false,
      updatedBy: null,
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ]);
}

function makeRecord(overrides: Partial<NormalizedTopServRecord> = {}): NormalizedTopServRecord {
  return {
    sourceShape: 'ssrv246_financial_report',
    sourceVariant: null,
    dealerCode: 'GR034',
    branchCode: 'CO01B',
    customerId: 'CUST1',
    customerName: 'Rahul Kumar',
    vehicleVin: 'VIN123',
    vehicleRegNo: 'KL-07-AB-1234',
    invoiceKey: { raw: 'TXA26-10455', normalized: 'TXA2610455' },
    jobOrderKey: { raw: 'JO-1', normalized: 'JO1' },
    occurredAt: { raw: '13/08/2026', status: 'parsed', isoDate: '2026-08-13', format: 'DD/MM/YYYY', ambiguousCandidates: null },
    amcFlag: false,
    amounts: { 'Total Invoice Amt Before Round Off': 11800, 'Total Tax': 1800 },
    raw: {},
    ...overrides,
  };
}

describe('recordToTransactionInput — eligible-amount source (brief section 7 + user decision)', () => {
  it('uses the tax-inclusive Financial Report total as the eligible amount', () => {
    const result = recordToTransactionInput(makeRecord(), 'cust-uuid', 'veh-uuid', 'dealer-uuid', makeConfig());
    expect(result.kind).toBe('ok');
    if (result.kind === 'ok') {
      expect(result.input.amount).toBe(11800);
      expect(result.input.external_reference).toBe('TXA2610455');
      expect(result.input.department).toBe('counter');
      expect(result.input.occurred_at).toBe('2026-08-13');
    }
  });

  it('skips non-Financial-Report shapes — not wired to the ledger in this build', () => {
    const result = recordToTransactionInput(
      makeRecord({ sourceShape: 'cost_and_sale_report' }),
      'cust-uuid',
      null,
      'dealer-uuid',
      makeConfig()
    );
    expect(result.kind).toBe('skip');
  });

  it('skips records with no usable invoice number', () => {
    const result = recordToTransactionInput(
      makeRecord({ invoiceKey: { raw: null, normalized: null } }),
      'cust-uuid',
      null,
      'dealer-uuid',
      makeConfig()
    );
    expect(result.kind).toBe('skip');
  });

  it('skips records with an ambiguous/unparseable invoice date rather than guessing', () => {
    const result = recordToTransactionInput(
      makeRecord({ occurredAt: { raw: '08/08/26', status: 'ambiguous', isoDate: null, format: null, ambiguousCandidates: ['2026-08-08', '2026-08-08'] } }),
      'cust-uuid',
      null,
      'dealer-uuid',
      makeConfig()
    );
    expect(result.kind).toBe('skip');
  });

  it('skips records missing the eligible-amount column', () => {
    const result = recordToTransactionInput(
      makeRecord({ amounts: { 'Total Invoice Amt Before Round Off': null } }),
      'cust-uuid',
      null,
      'dealer-uuid',
      makeConfig()
    );
    expect(result.kind).toBe('skip');
  });
});
