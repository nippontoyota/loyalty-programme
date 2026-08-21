// Maps a normalized TopServ Financial Report record into a `transactions`
// insert payload. Only the Financial Report shape is wired here — see
// system_configuration.TOPSERV_ELIGIBLE_AMOUNT_SOURCE (migration 0002)
// for why Cost-and-Sale/Ser-Info/AMC records are intentionally left
// unconnected to the ledger in this build.

import type { ConfigStore } from '../config';
import type { NormalizedTopServRecord } from './types';

export interface TransactionInsertInput {
  customer_id: string;
  vehicle_id: string | null;
  dealer_id: string;
  department: 'counter' | 'utrust' | 'insurance';
  transaction_type: string;
  category: string | null;
  amount: number;
  tax_amount: number | null;
  source_system: string;
  external_reference: string;
  status: 'posted';
  occurred_at: string;
}

export type ToTransactionResult =
  | { kind: 'ok'; input: TransactionInsertInput }
  | { kind: 'skip'; reason: string };

const ELIGIBLE_AMOUNT_SHAPE = 'ssrv246_financial_report';
const ELIGIBLE_AMOUNT_COLUMN = 'Total Invoice Amt Before Round Off';

export function recordToTransactionInput(
  record: NormalizedTopServRecord,
  customerId: string,
  vehicleId: string | null,
  dealerId: string,
  config: ConfigStore
): ToTransactionResult {
  if (record.sourceShape !== ELIGIBLE_AMOUNT_SHAPE) {
    return {
      kind: 'skip',
      reason: `Source shape '${record.sourceShape}' is not the configured eligible-amount source ` +
        `('${ELIGIBLE_AMOUNT_SHAPE}') — not wired to the ledger in this build.`,
    };
  }

  if (!record.invoiceKey.normalized) {
    return { kind: 'skip', reason: 'Record has no usable invoice number — cannot guarantee idempotency.' };
  }

  if (record.occurredAt.status !== 'parsed' || !record.occurredAt.isoDate) {
    return {
      kind: 'skip',
      reason: `Invoice date is '${record.occurredAt.status}', not confidently parsed — refusing to guess ` +
        `(raw: '${record.occurredAt.raw}').`,
    };
  }

  const amount = record.amounts[ELIGIBLE_AMOUNT_COLUMN];
  if (amount == null) {
    return { kind: 'skip', reason: `'${ELIGIBLE_AMOUNT_COLUMN}' is missing/unparseable on this record.` };
  }

  const taxAmount = record.amounts['Total Tax'] ?? null;
  const department = config.getWithDefault<'counter' | 'utrust' | 'insurance'>(
    'TOPSERV_FINANCIAL_REPORT_DEPARTMENT',
    'string'
  );

  return {
    kind: 'ok',
    input: {
      customer_id: customerId,
      vehicle_id: vehicleId,
      dealer_id: dealerId,
      department,
      transaction_type: 'service_billing',
      category: null,
      amount,
      tax_amount: taxAmount,
      source_system: 'topserv',
      external_reference: record.invoiceKey.normalized,
      status: 'posted',
      occurred_at: record.occurredAt.isoDate,
    },
  };
}
