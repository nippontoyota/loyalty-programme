// In-memory view over `system_configuration`, loaded once per process/
// request. Read-only by design — writes go through the admin config API
// (Phase 4), which must append an audit_logs row (migration 0006), so
// there is no `set()` here.

import { ConfigNotConfirmedError, ConfigTypeError, type ConfigRow, type ConfigValueType } from './types';

export class ConfigStore {
  private readonly rows: ReadonlyMap<string, ConfigRow>;

  constructor(rows: ConfigRow[]) {
    this.rows = new Map(rows.map((r) => [r.key, r]));
  }

  /** Raw row access — for admin/reporting UIs that display TBD status. */
  getRow(key: string): ConfigRow | undefined {
    return this.rows.get(key);
  }

  /**
   * Value for a key that has a working default even when not yet
   * confirmed as a final business decision (e.g. LOYALTY_TIER_PERIOD).
   * Throws only if the key is entirely missing from the table, which is
   * a deployment/migration bug, not a business-TBD.
   */
  getWithDefault<T = unknown>(key: string, expectedType: ConfigValueType): T {
    const row = this.requireRow(key);
    this.assertType(row, expectedType);
    if (row.value === null) {
      throw new ConfigNotConfirmedError(key, 'unset');
    }
    return row.value as T;
  }

  /**
   * Value for a key that must be a real, confirmed business decision
   * before the calling code path may proceed (e.g. redemption
   * parameters). Throws ConfigNotConfirmedError if unset or
   * is_confirmed = false — callers must handle that the same way
   * calculate.ts handles ineligibility: an explicit blocked state, not
   * a fallback number.
   */
  requireConfirmed<T = unknown>(key: string, expectedType: ConfigValueType): T {
    const row = this.requireRow(key);
    this.assertType(row, expectedType);
    if (row.value === null) {
      throw new ConfigNotConfirmedError(key, 'unset');
    }
    if (!row.isConfirmed) {
      throw new ConfigNotConfirmedError(key, 'not_confirmed');
    }
    return row.value as T;
  }

  isConfirmed(key: string): boolean {
    return this.requireRow(key).isConfirmed && this.requireRow(key).value !== null;
  }

  private requireRow(key: string): ConfigRow {
    const row = this.rows.get(key);
    if (!row) {
      throw new Error(
        `system_configuration key '${key}' does not exist. This is a missing-migration bug, not a TBD.`
      );
    }
    return row;
  }

  private assertType(row: ConfigRow, expectedType: ConfigValueType): void {
    if (row.valueType !== expectedType) {
      throw new ConfigTypeError(row.key, expectedType, row.valueType);
    }
  }
}
