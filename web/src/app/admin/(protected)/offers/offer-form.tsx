'use client';

import { useActionState } from 'react';
import { createOfferAction, type OfferFormState } from './actions';

const initialState: OfferFormState = { status: 'idle' };

export function OfferForm({ tiers }: { tiers: { id: string; name: string }[] }) {
  const [state, formAction, pending] = useActionState(createOfferAction, initialState);

  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input name="title" placeholder="Offer title" required className="rounded-lg border border-border bg-surface px-3 py-2 text-sm sm:col-span-2" />
      <textarea
        name="description"
        placeholder="Description"
        required
        rows={2}
        className="rounded-lg border border-border bg-surface px-3 py-2 text-sm sm:col-span-2"
      />
      <select name="eligibleTierId" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm">
        <option value="">All tiers</option>
        {tiers.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}+
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <input name="startsAt" type="date" className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
        <input name="endsAt" type="date" className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm" />
      </div>

      {state.status !== 'idle' && (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`sm:col-span-2 text-sm ${state.status === 'error' ? 'text-[color:var(--danger)]' : 'text-[color:var(--success)]'}`}
        >
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="sm:col-span-2 rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Creating…' : 'Create offer'}
      </button>
    </form>
  );
}
