// Flattens the nested NormalizedTopServRecord / NormalizedAmcRecord
// shapes into flat rows for the consolidated review CSVs. The full
// original row is kept as a single trailing JSON column (`rawJson`)
// rather than exploded into dozens of source-specific columns — shapes 1
// and 3 alone carry 40-75 original columns each, and BP/GS don't even
// share a column set, so exploding raw would make the review file
// unreadable rather than more useful. Everything the parser actually
// normalized is still its own column.

import type { CsvValue } from './csv-writer';
import type { NormalizedAmcRecord, NormalizedTopServRecord } from './types';

export function amountColumns(records: { amounts: Record<string, unknown> }[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const r of records) {
    for (const key of Object.keys(r.amounts)) {
      if (!seen.has(key)) {
        seen.add(key);
        ordered.push(key);
      }
    }
  }
  return ordered;
}

const TOPSERV_BASE_COLUMNS = [
  'sourceFile',
  'sourceShape',
  'sourceVariant',
  'dealerCode',
  'branchCode',
  'customerId',
  'customerName',
  'vehicleVin',
  'vehicleRegNo',
  'invoiceKeyRaw',
  'invoiceKeyNormalized',
  'jobOrderKeyRaw',
  'jobOrderKeyNormalized',
  'occurredAtRaw',
  'occurredAtStatus',
  'occurredAtIsoDate',
  'occurredAtFormat',
  'occurredAtAmbiguousCandidates',
  'amcFlag',
];

export function topServCsvColumns(amountCols: string[]): string[] {
  return [...TOPSERV_BASE_COLUMNS, ...amountCols.map((c) => `amount_${c}`), 'rawJson'];
}

export function flattenTopServRecord(
  record: NormalizedTopServRecord,
  sourceFile: string
): Record<string, CsvValue> {
  const row: Record<string, CsvValue> = {
    sourceFile,
    sourceShape: record.sourceShape,
    sourceVariant: record.sourceVariant,
    dealerCode: record.dealerCode,
    branchCode: record.branchCode,
    customerId: record.customerId,
    customerName: record.customerName,
    vehicleVin: record.vehicleVin,
    vehicleRegNo: record.vehicleRegNo,
    invoiceKeyRaw: record.invoiceKey.raw,
    invoiceKeyNormalized: record.invoiceKey.normalized,
    jobOrderKeyRaw: record.jobOrderKey.raw,
    jobOrderKeyNormalized: record.jobOrderKey.normalized,
    occurredAtRaw: record.occurredAt.raw,
    occurredAtStatus: record.occurredAt.status,
    occurredAtIsoDate: record.occurredAt.isoDate,
    occurredAtFormat: record.occurredAt.format,
    occurredAtAmbiguousCandidates: record.occurredAt.ambiguousCandidates?.join('|') ?? null,
    amcFlag: record.amcFlag,
    rawJson: JSON.stringify(record.raw),
  };
  for (const [key, value] of Object.entries(record.amounts)) {
    row[`amount_${key}`] = value;
  }
  return row;
}

const AMC_BASE_COLUMNS = [
  'sourceFile',
  'dealerGroupCode',
  'dealerBranchCode',
  'customerId',
  'customerName',
  'vehicleVin',
  'amcContractIdRaw',
  'amcContractIdNormalized',
  'purchaseDateRaw',
  'purchaseDateStatus',
  'purchaseDateIsoDate',
  'purchaseDateFormat',
  'purchaseDateAmbiguousCandidates',
  'expiryDateRaw',
  'expiryDateStatus',
  'expiryDateIsoDate',
  'expiryDateFormat',
  'expiryDateAmbiguousCandidates',
];

export function amcCsvColumns(amountCols: string[]): string[] {
  return [...AMC_BASE_COLUMNS, ...amountCols.map((c) => `amount_${c}`), 'rawJson'];
}

export function flattenAmcRecord(record: NormalizedAmcRecord, sourceFile: string): Record<string, CsvValue> {
  const row: Record<string, CsvValue> = {
    sourceFile,
    dealerGroupCode: record.dealerGroupCode,
    dealerBranchCode: record.dealerBranchCode,
    customerId: record.customerId,
    customerName: record.customerName,
    vehicleVin: record.vehicleVin,
    amcContractIdRaw: record.amcContractId.raw,
    amcContractIdNormalized: record.amcContractId.normalized,
    purchaseDateRaw: record.purchaseDate.raw,
    purchaseDateStatus: record.purchaseDate.status,
    purchaseDateIsoDate: record.purchaseDate.isoDate,
    purchaseDateFormat: record.purchaseDate.format,
    purchaseDateAmbiguousCandidates: record.purchaseDate.ambiguousCandidates?.join('|') ?? null,
    expiryDateRaw: record.expiryDate.raw,
    expiryDateStatus: record.expiryDate.status,
    expiryDateIsoDate: record.expiryDate.isoDate,
    expiryDateFormat: record.expiryDate.format,
    expiryDateAmbiguousCandidates: record.expiryDate.ambiguousCandidates?.join('|') ?? null,
    rawJson: JSON.stringify(record.raw),
  };
  for (const [key, value] of Object.entries(record.amounts)) {
    row[`amount_${key}`] = value;
  }
  return row;
}
