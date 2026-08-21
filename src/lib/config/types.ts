// Typed access to `system_configuration` (migration 0002). Kept separate
// from callers so nothing in the codebase reads process.env or hard-codes
// a business number directly — every cross-cutting rule that isn't yet
// (or may never be) a hard-coded constant goes through this store.

export type ConfigValueType = 'string' | 'number' | 'boolean' | 'date' | 'string_array';

export interface ConfigRow {
  key: string;
  value: unknown;          // raw jsonb value, null when not yet set
  valueType: ConfigValueType;
  description: string;
  isConfirmed: boolean;
  updatedBy: string | null;
  updatedAt: string;
}

// Thrown when code asks for a value that is either unset or explicitly
// not-yet-confirmed, for a call site that requires a real decision to
// proceed (e.g. redemption). Mirrors calculate.ts's rule: never silently
// substitute a placeholder for a business number that hasn't been signed
// off. Call sites that can legitimately tolerate a working default (e.g.
// LOYALTY_TIER_PERIOD) should use `getWithDefault`, not this path.
export class ConfigNotConfirmedError extends Error {
  constructor(public readonly key: string, reason: 'unset' | 'not_confirmed') {
    super(
      reason === 'unset'
        ? `system_configuration.${key} has not been set. This value is required and has no safe default.`
        : `system_configuration.${key} is only a placeholder default (is_confirmed = false), not a confirmed ` +
          `business decision. Refusing to use it for this operation.`
    );
    this.name = 'ConfigNotConfirmedError';
  }
}

export class ConfigTypeError extends Error {
  constructor(key: string, expected: ConfigValueType, actual: unknown) {
    super(`system_configuration.${key} expected type '${expected}', got ${JSON.stringify(actual)}.`);
    this.name = 'ConfigTypeError';
  }
}
