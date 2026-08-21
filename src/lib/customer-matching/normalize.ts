// Normalization + name-similarity helpers. No fuzzy-matching library
// dependency — this is a small, auditable Jaro-Winkler-free token
// overlap score, deliberately conservative (see match.ts for why a low
// score routes to review rather than blocking or auto-linking).

/** Strips everything but digits and the leading '+', keeps last 10 digits
 * comparable regardless of '+91'/'0'/no-prefix input variants. */
export function normalizeMobile(raw: string): string {
  const digitsOnly = raw.replace(/[^\d]/g, '');
  return digitsOnly.slice(-10);
}

function normalizeNameTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Token-set overlap ratio in [0, 1]. Order-independent (handles "Kumar
 * Rahul" vs "Rahul Kumar") and tolerant of a missing middle name/initial,
 * but not of a genuinely different name — "Rahul Kumar" vs "Rakesh
 * Kumar" scores 0.5, not high enough to auto-trust on its own (see
 * MATCH_CONFIDENCE_THRESHOLD in match.ts).
 */
export function nameSimilarity(a: string, b: string): number {
  const tokensA = new Set(normalizeNameTokens(a));
  const tokensB = new Set(normalizeNameTokens(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) overlap++;
  }
  return overlap / Math.max(tokensA.size, tokensB.size);
}
