'use client';

import { useActionState } from 'react';
import { resolveUnmatchedAction, type ResolveState } from './actions';

const initialState: ResolveState = { status: 'idle' };

export function ResolveForm({ id }: { id: string }) {
  const [state, formAction, pending] = useActionState(resolveUnmatchedAction, initialState);

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input
        name="customerId"
        placeholder="Customer ID to link"
        className="w-64 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Resolving…' : 'Resolve'}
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
