// Date columns in these exports mix formats WITHIN THE SAME COLUMN (see
// README / task notes on Ser Info Report's Job Open Date: 4-digit-year
// values are unambiguously MM/DD/YYYY, but 2-digit-year values are almost
// entirely ambiguous — neither component exceeds 12 for ~90% of them, and
// the two readings land in different months). Because of that, this
// sniffer deliberately works value-by-value, with no file-wide or
// column-wide "majority format" inference: a value is only resolved when
// its own digits make the day/month order unambiguous (one component > 12
// or both readings agree). Anything else is flagged, not guessed.

import type { DateSniffResult } from './types';

const ISO_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/;
const SLASH_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?\s*$/;

function isValidYMD(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isoDateString(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// 2-digit years in this dataset are all near-term (2026); assume 2000+.
function resolveYear(yStr: string): number {
  return yStr.length === 2 ? 2000 + Number(yStr) : Number(yStr);
}

function missing(raw: string | null): DateSniffResult {
  return { raw, status: 'missing', isoDate: null, format: null, ambiguousCandidates: null };
}
function unparseable(raw: string): DateSniffResult {
  return { raw, status: 'unparseable', isoDate: null, format: null, ambiguousCandidates: null };
}
function parsed(raw: string, isoDate: string, format: string): DateSniffResult {
  return { raw, status: 'parsed', isoDate, format, ambiguousCandidates: null };
}
function ambiguous(raw: string, candidates: string[]): DateSniffResult {
  return { raw, status: 'ambiguous', isoDate: null, format: null, ambiguousCandidates: candidates };
}

export function sniffDate(raw: string | null | undefined): DateSniffResult {
  if (raw == null) return missing(null);
  const trimmed = String(raw).trim();
  if (!trimmed) return missing(trimmed);

  const iso = trimmed.match(ISO_RE);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    return isValidYMD(y, m, d) ? parsed(trimmed, isoDateString(y, m, d), 'YYYY-MM-DD') : unparseable(trimmed);
  }

  const slash = trimmed.match(SLASH_RE);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const year = resolveYear(slash[3]);

    // Candidate 1: a = month, b = day
    const mdValid = a >= 1 && a <= 12 && isValidYMD(year, a, b);
    // Candidate 2: a = day, b = month
    const dmValid = b >= 1 && b <= 12 && isValidYMD(year, b, a);

    if (mdValid && dmValid) {
      const mdIso = isoDateString(year, a, b);
      const dmIso = isoDateString(year, b, a);
      if (mdIso === dmIso) return parsed(trimmed, mdIso, 'MM/DD/YYYY');
      return ambiguous(trimmed, [mdIso, dmIso]);
    }
    if (mdValid) return parsed(trimmed, isoDateString(year, a, b), 'MM/DD/YYYY');
    if (dmValid) return parsed(trimmed, isoDateString(year, b, a), 'DD/MM/YYYY');
    return unparseable(trimmed);
  }

  return unparseable(trimmed);
}
