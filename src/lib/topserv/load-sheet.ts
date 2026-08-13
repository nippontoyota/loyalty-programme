// Shared loader for TopServ export files (.csv, .xlsx, .xls).
//
// `raw: true` is load-bearing: without it, SheetJS's CSV reader
// auto-detects date-looking strings and silently reformats them (e.g.
// "01/08/2026" becomes "1/8/26") before we ever see the original text,
// which would corrupt the exact-format sniffing the date parser depends
// on. Verified against the real sample files — xlsx/xls are unaffected
// (their date-like columns are already stored as text), but CSV is not
// safe without this flag.

import * as XLSX from 'xlsx';

export interface SheetRows {
  header: string[];
  rows: (string | null)[][];
}

export function loadSheetRows(filePath: string): SheetRows {
  const workbook = XLSX.readFile(filePath, { raw: true });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    raw: false,
    defval: null,
  }) as (string | null)[][];

  const header = (rows[0] ?? []).map((h) => (h == null ? '' : String(h).trim()));
  return { header, rows: rows.slice(1).filter((r) => r.some((c) => c != null && c !== '')) };
}

// Builds a header-name -> value object for one data row. Columns with a
// blank header (trailing unnamed CSV column, etc.) are dropped — they
// carry no addressable name and nothing in these shapes reads them.
export function rowToObject(header: string[], row: (string | null)[]): Record<string, string | null> {
  const obj: Record<string, string | null> = {};
  for (let i = 0; i < header.length; i++) {
    const key = header[i];
    if (!key) continue;
    const value = row[i];
    obj[key] = value == null || value === '' ? null : value;
  }
  return obj;
}

export function requireColumns(header: string[], required: string[]): void {
  const missing = required.filter((c) => !header.includes(c));
  if (missing.length > 0) {
    throw new Error(`Missing expected column(s): ${missing.join(', ')}. Found: ${header.join(', ')}`);
  }
}

// Reads just the header row, for shape classification, without parsing
// the whole file.
export function peekHeader(filePath: string): string[] {
  return loadSheetRows(filePath).header;
}
