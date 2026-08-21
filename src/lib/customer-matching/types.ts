// Customer identity matching — deliberately isolated from the rest of
// the app (per brief section 3) so mobile-number matching can later be
// replaced or supplemented with a stronger identifier (Nippon customer
// ID, CRM ID) without touching signup/portal code, which only ever sees
// a MatchResult.

export interface SignupInput {
  enteredName: string;
  enteredMobile: string;
}

// Minimal shape this module needs from `customers` — kept narrow so
// callers don't have to import the full customers row type.
export interface CustomerCandidate {
  id: string;
  name: string;
  primaryMobile: string;
  alternateMobile: string | null;
  whatsappMobile: string | null;
}

export type MatchOutcome =
  // Exactly one mobile match, name-similarity above the trust threshold
  // (or multiple mobile matches narrowed to exactly one by name) —
  // safe to auto-link.
  | { kind: 'matched'; customerId: string; confidence: number }
  // Zero mobile matches — genuinely no existing record. Caller creates
  // a new `customers` row; this is not an error, see service.ts.
  | { kind: 'no_match' }
  // One or more mobile matches, but not safely resolvable to a single
  // customer (multiple candidates that name can't narrow to one, or a
  // single candidate whose name looks like a different person). Must
  // NOT be auto-linked — flagged for admin review instead.
  | { kind: 'ambiguous'; candidateCustomerIds: string[]; reason: string };
