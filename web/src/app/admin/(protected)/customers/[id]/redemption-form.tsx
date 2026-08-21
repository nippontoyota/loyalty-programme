'use client';

import { useActionState, useState } from 'react';
import { redeemCustomerPointsAction, type RedeemPointsState } from '../actions';

export interface RedemptionCategory {
  id: string;
  name: string;
  cap: number;
}

const initialState: RedeemPointsState = { status: 'idle' };

export function RedemptionForm({ customerId, categories }: { customerId: string; categories: RedemptionCategory[] }) {
  const [state, formAction, pending] = useActionState(redeemCustomerPointsAction, initialState);
  // Controlled so a successful submission (which resets the underlying
  // <form>'s uncontrolled fields) doesn't snap the category back to the
  // top option — useful when staff process several same-category
  // redemptions back to back.
  const [rewardId, setRewardId] = useState(categories[0]?.id ?? '');

  if (categories.length === 0) {
    return <p className="text-sm text-foreground/50">No active redemption categories configured.</p>;
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="customerId" value={customerId} />

      <div className="flex gap-3">
        <select
          name="rewardId"
          required
          value={rewardId}
          onChange={(e) => setRewardId(e.target.value)}
          className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} — max {c.cap} pts
            </option>
          ))}
        </select>
        <input
          name="redeemPoints"
          type="number"
          min={1}
          required
          placeholder="Points"
          className="w-32 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
        />
      </div>

      <input
        name="redeemReference"
        type="text"
        required
        placeholder="Reference (required — e.g. invoice/ticket #)"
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
        onClick={(e) => {
          if (!confirm('Redeem these points now? This deducts them from the customer immediately.')) e.preventDefault();
        }}
        className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Redeeming…' : 'Redeem points'}
      </button>
    </form>
  );
}
