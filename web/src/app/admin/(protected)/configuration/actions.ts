'use server';

import { revalidatePath } from 'next/cache';
import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { writeAuditLog } from '../../../../../../src/lib/audit';
import { requireAdminRole } from '../../../../lib/data/current-admin';

export interface ConfigFormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
}

function parseValue(raw: string, valueType: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === '') return null;

  switch (valueType) {
    case 'number': {
      const n = Number(trimmed);
      if (!Number.isFinite(n)) throw new Error(`'${raw}' is not a valid number.`);
      return n;
    }
    case 'boolean':
      if (trimmed !== 'true' && trimmed !== 'false') throw new Error(`Boolean value must be 'true' or 'false'.`);
      return trimmed === 'true';
    case 'string_array':
      return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    case 'date':
    case 'string':
    default:
      return trimmed;
  }
}

export async function updateConfigAction(_prev: ConfigFormState, formData: FormData): Promise<ConfigFormState> {
  // Configuration governs unconfirmed business rules (redemption rate,
  // tier period, etc.) — restricted to SUPER_ADMIN per brief section 25.
  const admin = await requireAdminRole(['SUPER_ADMIN']);

  const key = String(formData.get('key') ?? '');
  const rawValue = String(formData.get('value') ?? '');
  const isConfirmed = formData.get('isConfirmed') === 'on';

  if (!key) return { status: 'error', message: 'Missing key.' };

  const db = getServiceRoleClient();
  const { data: existing, error: fetchError } = await db
    .from('system_configuration')
    .select('value, value_type, is_confirmed')
    .eq('key', key)
    .single();
  if (fetchError) return { status: 'error', message: fetchError.message };

  let parsed: unknown;
  try {
    parsed = parseValue(rawValue, existing.value_type);
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : 'Invalid value.' };
  }

  const { error } = await db
    .from('system_configuration')
    .update({ value: parsed, is_confirmed: isConfirmed, updated_by: admin.email, updated_at: new Date().toISOString() })
    .eq('key', key);
  if (error) return { status: 'error', message: error.message };

  await writeAuditLog(db, {
    actorType: 'admin',
    actor: admin.email,
    action: 'config.update',
    entityType: 'system_configuration',
    entityId: undefined,
    before: { value: existing.value, isConfirmed: existing.is_confirmed },
    after: { value: parsed, isConfirmed },
    reason: `Updated ${key}`,
  });

  revalidatePath('/admin/configuration');
  return { status: 'success', message: `${key} updated.` };
}
