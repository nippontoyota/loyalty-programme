'use client';

import { useActionState } from 'react';
import { createDealerAction, type DealerFormState } from './actions';

const initialState: DealerFormState = { status: 'idle' };

export function DealerForm() {
  const [state, formAction, pending] = useActionState(createDealerAction, initialState);

  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <input name="name" placeholder="Showroom name" required className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
      <input
        name="branchCode"
        placeholder="Branch code (e.g. CO01B)"
        required
        className="rounded-lg border border-border bg-surface px-3 py-2 text-sm uppercase"
      />
      <input name="location" placeholder="Location (optional)" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm" />

      {state.status !== 'idle' && (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`sm:col-span-3 text-sm ${state.status === 'error' ? 'text-[color:var(--danger)]' : 'text-[color:var(--success)]'}`}
        >
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="sm:col-span-3 rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Adding…' : 'Add showroom'}
      </button>
    </form>
  );
}
