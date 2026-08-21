// Pure matching decision — no I/O. `service.ts` runs the mobile-number
// query against `customers` and hands the resulting candidate rows here;
// this function only decides matched / no_match / ambiguous. Kept pure
// so the decision logic (the part that must never accidentally attach a
// customer to someone else's history) is directly unit-testable without
// a database.
//
// Strategy, per brief section 3:
//   1. Mobile number is the primary key for candidate lookup (done by
//      the caller, not here).
//   2. Name is a secondary validation signal on top of a mobile match —
//      never the sole basis for linking.
//   3. Ambiguity (multiple mobile matches, or a single match with a
//      name that doesn't look like the same person) is never resolved
//      automatically — it's flagged for admin review instead.

import { nameSimilarity, normalizeMobile } from './normalize';
import type { CustomerCandidate, MatchOutcome, SignupInput } from './types';

// Below this, a name is treated as "doesn't look like the same person"
// rather than a spelling variation. Conservative by design: a false
// "ambiguous" costs an admin a review click; a false "matched" costs a
// customer someone else's loyalty history. See normalize.ts for the
// scoring scheme this threshold applies to.
export const MATCH_CONFIDENCE_THRESHOLD = 0.5;

export function matchCustomer(input: SignupInput, candidates: CustomerCandidate[]): MatchOutcome {
  if (candidates.length === 0) {
    return { kind: 'no_match' };
  }

  const scored = candidates.map((c) => ({
    candidate: c,
    score: nameSimilarity(input.enteredName, c.name),
  }));

  const trusted = scored.filter((s) => s.score >= MATCH_CONFIDENCE_THRESHOLD);

  if (trusted.length === 1) {
    return { kind: 'matched', customerId: trusted[0].candidate.id, confidence: trusted[0].score };
  }

  if (candidates.length === 1) {
    return {
      kind: 'ambiguous',
      candidateCustomerIds: [candidates[0].id],
      reason: `Single mobile match but name similarity ${scored[0].score.toFixed(2)} is below the ` +
        `${MATCH_CONFIDENCE_THRESHOLD} trust threshold ("${input.enteredName}" vs "${candidates[0].name}").`,
    };
  }

  if (trusted.length === 0) {
    return {
      kind: 'ambiguous',
      candidateCustomerIds: candidates.map((c) => c.id),
      reason: `${candidates.length} customers share this mobile number and none has a name similarity ` +
        `>= ${MATCH_CONFIDENCE_THRESHOLD} against "${input.enteredName}".`,
    };
  }

  // trusted.length > 1
  return {
    kind: 'ambiguous',
    candidateCustomerIds: trusted.map((s) => s.candidate.id),
    reason: `${trusted.length} customers share this mobile number and have similarly-matching names — ` +
      `cannot resolve to one without admin review (possible shared/family number).`,
  };
}

export { normalizeMobile };
