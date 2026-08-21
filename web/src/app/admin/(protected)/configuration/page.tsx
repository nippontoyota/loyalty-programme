import { getServiceRoleClient } from '../../../../../../src/lib/db';
import { ConfigRowForm } from './config-row-form';

interface ConfigRow {
  key: string;
  value: unknown;
  value_type: string;
  description: string;
  is_confirmed: boolean;
  updated_by: string | null;
  updated_at: string;
}

export default async function AdminConfigurationPage() {
  const db = getServiceRoleClient();
  const { data, error } = await db.from('system_configuration').select('*').order('key');
  if (error) throw new Error(error.message);
  const rows = data as ConfigRow[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-navy">Configuration</h1>
        <p className="mt-1 text-sm text-foreground/60">
          Cross-cutting rules kept out of application code. Rows marked <em>not confirmed</em> are working
          defaults, not signed-off business decisions — see each description for why.
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((row) => (
          <div key={row.key} className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <code className="text-sm font-semibold text-brand-navy">{row.key}</code>
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  row.is_confirmed
                    ? 'bg-[color:var(--success)]/10 text-[color:var(--success)]'
                    : 'bg-[color:var(--warning)]/10 text-[color:var(--warning)]'
                }`}
              >
                {row.is_confirmed ? 'Confirmed' : 'TBD — placeholder default'}
              </span>
            </div>
            <p className="mb-3 text-xs text-foreground/60">{row.description}</p>
            <ConfigRowForm configKey={row.key} value={row.value} isConfirmed={row.is_confirmed} />
            {row.updated_by && (
              <p className="mt-2 text-[11px] text-foreground/40">
                Last updated by {row.updated_by} on {new Date(row.updated_at).toLocaleString()}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
