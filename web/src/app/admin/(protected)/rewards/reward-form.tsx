'use client';

import { useActionState } from 'react';
import { createRewardAction, type RewardFormState } from './actions';

const initialState: RewardFormState = { status: 'idle' };

export function RewardForm({ tiers }: { tiers: { id: string; name: string }[] }) {
  const [state, formAction, pending] = useActionState(createRewardAction, initialState);

  return (
    <form action={formAction} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <input name="name" placeholder="Reward name" required className="rounded-lg border border-border bg-surface px-3 py-2 text-sm sm:col-span-2" />
      <textarea
        name="description"
        placeholder="Description (optional)"
        rows={2}
        className="rounded-lg border border-border bg-surface px-3 py-2 text-sm sm:col-span-2"
      />
      <div>
        <input
          name="requiredPoints"
          type="number"
          min={1}
          required
          placeholder="Cap per redemption (points)"
          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
        <p className="mt-1 text-xs text-foreground/50">Max points a staff member can redeem against this category in one visit.</p>
      </div>
      <input
        name="quantityAvailable"
        type="number"
        min={0}
        placeholder="Quantity available (blank = unlimited)"
        className="rounded-lg border border-border bg-surface px-3 py-2 text-sm"
      />
      <select name="eligibleTierId" className="rounded-lg border border-border bg-surface px-3 py-2 text-sm sm:col-span-2">
        <option value="">All tiers</option>
        {tiers.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}+
          </option>
        ))}
      </select>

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
        {pending ? 'Creating…' : 'Create reward'}
      </button>
    </form>
  );
}
