// Invoice/job-order identifiers appear WITH hyphens in files 1-2
// (e.g. TXA26-10455) and WITHOUT hyphens in file 3 (TXA2610441) for the
// same underlying number. This is the one normalization function that
// must be used before any cross-file join or lookup on these keys.

import type { NormalizedKey } from './types';

export function normalizeDocKey(raw: string | null | undefined): NormalizedKey {
  if (raw == null) return { raw: null, normalized: null };
  const trimmed = String(raw).trim();
  if (!trimmed) return { raw: null, normalized: null };
  return { raw: trimmed, normalized: trimmed.toUpperCase().replace(/-/g, '') };
}
