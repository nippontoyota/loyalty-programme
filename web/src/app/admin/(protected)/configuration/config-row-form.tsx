'use client';

import { useActionState } from 'react';
import { updateConfigAction, type ConfigFormState } from './actions';

const initialState: ConfigFormState = { status: 'idle' };

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

export function ConfigRowForm({
  configKey,
  value,
  isConfirmed,
}: {
  configKey: string;
  value: unknown;
  isConfirmed: boolean;
}) {
  const [state, formAction, pending] = useActionState(updateConfigAction, initialState);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="key" value={configKey} />
      <input
        name="value"
        defaultValue={displayValue(value)}
        placeholder="(not set)"
        className="w-56 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm"
      />
      <label className="flex items-center gap-1.5 text-xs text-foreground/60">
        <input type="checkbox" name="isConfirmed" defaultChecked={isConfirmed} />
        Confirmed
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Saving…' : 'Save'}
      </button>
      {state.status !== 'idle' && (
        <span
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`text-xs ${state.status === 'error' ? 'text-[color:var(--danger)]' : 'text-[color:var(--success)]'}`}
        >
          {state.message}
        </span>
      )}
    </form>
  );
}
