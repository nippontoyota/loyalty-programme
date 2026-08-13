// Minimal CSV writer for the consolidated review output. Values are
// quoted whenever they contain a comma, quote, or newline; embedded
// quotes are doubled per RFC 4180.

export type CsvValue = string | number | boolean | null | undefined;

function escapeCsvValue(value: CsvValue): string {
  if (value == null) return '';
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(columns: string[], rows: Record<string, CsvValue>[]): string {
  const lines = [columns.map(escapeCsvValue).join(',')];
  for (const row of rows) {
    lines.push(columns.map((c) => escapeCsvValue(row[c])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
