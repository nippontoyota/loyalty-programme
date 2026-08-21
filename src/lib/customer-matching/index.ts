export * from './types';
export { matchCustomer, normalizeMobile, MATCH_CONFIDENCE_THRESHOLD } from './match';
export { nameSimilarity } from './normalize';
export { findCandidatesByMobile, registerAndMatch } from './service';
export type { RegisterResult } from './service';
