import type { SupabaseClient } from '@supabase/supabase-js';
import { ConfigStore } from './store';
import type { ConfigRow } from './types';

interface SystemConfigurationRow {
  key: string;
  value: unknown;
  value_type: ConfigRow['valueType'];
  description: string;
  is_confirmed: boolean;
  updated_by: string | null;
  updated_at: string;
}

export async function loadConfigStore(db: SupabaseClient): Promise<ConfigStore> {
  const { data, error } = await db.from('system_configuration').select('*');
  if (error) {
    throw new Error(`Failed to load system_configuration: ${error.message}`);
  }

  const rows: ConfigRow[] = (data as SystemConfigurationRow[]).map((r) => ({
    key: r.key,
    value: r.value,
    valueType: r.value_type,
    description: r.description,
    isConfirmed: r.is_confirmed,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at,
  }));

  return new ConfigStore(rows);
}
