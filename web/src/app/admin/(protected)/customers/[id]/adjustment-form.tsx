'use client';

import { useActionState } from 'react';
import { adjustCustomerPointsAction, type AdjustPointsState } from '../actions';

const initialState: AdjustPointsState = { status: 'idle' };

export function AdjustmentForm({ customerId }: { customerId: string }) {
  const [state, formAction, pending] = useActionState(adjustCustomerPointsAction, initialState);

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="customerId" value={customerId} />

      <div className="flex gap-3">
        <select name="direction" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
          <option value="add">Add points</option>
          <option value="remove">Remove points</option>
        </select>
        <input
          name="points"
          type="number"
          min={1}
          required
          placeholder="Points"
          className="w-32 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
      </div>

      <input
        name="reference"
        type="text"
        placeholder="Reference (optional — e.g. ticket #)"
        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
      />

      <textarea
        name="reason"
        required
        placeholder="Reason (required — this is audited)"
        rows={2}
        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
      />

      {state.status !== 'idle' && (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`text-sm ${state.status === 'error' ? 'text-[color:var(--danger)]' : 'text-[color:var(--success)]'}`}
        >
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Saving…' : 'Apply adjustment'}
      </button>
    </form>
  );
}
