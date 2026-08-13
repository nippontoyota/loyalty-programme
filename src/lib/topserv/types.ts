// TopServ export parsing/normalization layer — Kalamassery branch (dealer
// GR034, branch CO01B). Produces normalized intermediate records only.
//
// Deliberately NOT transactions-table rows: the loyalty-eligible amount
// field is still an open decision (financial report's "Total Invoice Amt
// Before Round Off" vs cost-and-sale's "Total Sale" disagree materially —
// see README). Both raw amount fields are preserved, unselected.

export type SourceShape =
  | 'ssrv246_financial_report'
  | 'cost_and_sale_report'
  | 'ser_info_report'
  | 'amc_report';

export type SerInfoVariant = 'BP' | 'GS';

export type DateSniffStatus = 'parsed' | 'ambiguous' | 'unparseable' | 'missing';

export interface DateSniffResult {
  raw: string | null;
  status: DateSniffStatus;
  // 'YYYY-MM-DD', set only when status === 'parsed'.
  isoDate: string | null;
  // Which interpretation was used to parse, e.g. 'YYYY-MM-DD', 'MM/DD/YYYY',
  // 'DD/MM/YYYY'. Set only when status === 'parsed'.
  format: string | null;
  // When status === 'ambiguous', the distinct ISO dates each plausible
  // reading produces (deduped — e.g. "8/8/26" is never ambiguous since
  // both readings agree).
  ambiguousCandidates: string[] | null;
}

export interface NormalizedKey {
  raw: string | null;
  // Uppercased, hyphens stripped — comparable across files 1-2 (hyphenated)
  // and file 3 (unhyphenated) for the same underlying document number.
  normalized: string | null;
}

// Shared by files 1-3 (invoice/visit-level or line-item-level records).
// AMC (file 4) is a different grain and gets its own type — see
// NormalizedAmcRecord.
export interface NormalizedTopServRecord {
  sourceShape: Exclude<SourceShape, 'amc_report'>;
  sourceVariant: SerInfoVariant | null;

  dealerCode: string | null;
  branchCode: string | null;

  customerId: string | null;
  customerName: string | null;

  vehicleVin: string | null;
  vehicleRegNo: string | null;

  invoiceKey: NormalizedKey;
  jobOrderKey: NormalizedKey;

  // The single date this parser treats as the record's primary timestamp.
  // Which source column feeds this differs per shape — see each parser's
  // header comment. The full row (incl. every other date column) is kept
  // in `raw` for anything that needs a different date.
  occurredAt: DateSniffResult;

  // null where the source shape carries no AMC Flag column at all
  // (cost_and_sale_report never does) — distinct from an explicit 'N'.
  amcFlag: boolean | null;

  // Every column that looks like a monetary amount, keyed by its original
  // source column name, parsed to a number (or null if blank/unparseable).
  // No field here is designated "the" transaction amount.
  amounts: Record<string, number | null>;

  // Full original row, string-keyed by source column name, values as read
  // (post XLSX/CSV string coercion, pre any parsing) — for traceability
  // and for any column not otherwise surfaced above.
  raw: Record<string, string | null>;
}

// AMC contracts are one row per contract, not per visit/invoice — a
// different grain from files 1-3. Deliberately not unified with
// NormalizedTopServRecord.
export interface NormalizedAmcRecord {
  sourceShape: 'amc_report';

  dealerGroupCode: string | null;
  dealerBranchCode: string | null;

  customerId: string | null;
  customerName: string | null;

  vehicleVin: string | null;

  amcContractId: NormalizedKey;

  purchaseDate: DateSniffResult;
  expiryDate: DateSniffResult;

  amounts: Record<string, number | null>;
  raw: Record<string, string | null>;
}

export class TopServParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TopServParseError';
  }
}
