// Single write path for audit_logs (migration 0007). Anything that
// mutates loyalty-consequential state on an admin's behalf must call
// this — never write to audit_logs directly from elsewhere, so there is
// exactly one place that shapes what an audit record looks like.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface AuditEvent {
  actorType: 'admin' | 'system' | 'customer';
  actor: string;
  action: string;
  entityType: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  ipAddress?: string;
  userAgent?: string;
}

export async function writeAuditLog(db: SupabaseClient, event: AuditEvent): Promise<void> {
  const { error } = await db.from('audit_logs').insert({
    actor_type: event.actorType,
    actor: event.actor,
    action: event.action,
    entity_type: event.entityType,
    entity_id: event.entityId ?? null,
    before: event.before ?? null,
    after: event.after ?? null,
    reason: event.reason ?? null,
    ip_address: event.ipAddress ?? null,
    user_agent: event.userAgent ?? null,
  });
  if (error) throw new Error(`Failed to write audit_logs entry: ${error.message}`);
}
