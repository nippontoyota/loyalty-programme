// Amount fields arrive as strings like "        1,236.00" (padded,
// thousands-separated) or "  0.00" or blank. Parenthesized values are
// treated as negative, matching common accounting-export convention.

export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  let negative = false;
  let s = trimmed;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/,/g, '');

  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;

  const value = Number(s);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

export function parseYesNoFlag(raw: string | null | undefined): boolean | null {
  if (raw == null) return null;
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === 'Y' || trimmed === 'YES') return true;
  if (trimmed === 'N' || trimmed === 'NO') return false;
  return null;
}
