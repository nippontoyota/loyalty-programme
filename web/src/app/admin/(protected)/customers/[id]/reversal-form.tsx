'use client';

import { useActionState, useState } from 'react';
import { reverseInvoiceAction, type ReverseInvoiceState } from '../actions';

const initialState: ReverseInvoiceState = { status: 'idle' };

export function ReversalForm({ customerId, transactionId }: { customerId: string; transactionId: string }) {
  const [state, formAction, pending] = useActionState(reverseInvoiceAction, initialState);
  const [open, setOpen] = useState(false);

  if (state.status === 'success') {
    return (
      <span role="status" className="text-xs text-[color:var(--success)]">
        {state.message}
      </span>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-[color:var(--danger)] hover:underline">
        Reverse
      </button>
    );
  }

  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="transactionId" value={transactionId} />
      <input
        name="reason"
        required
        placeholder="Reason for reversal"
        className="w-40 rounded-lg border border-border bg-surface px-2 py-1 text-xs"
      />
      <button
        type="submit"
        disabled={pending}
        onClick={(e) => {
          if (!confirm('Reverse this invoice? This claws back the points it earned — this cannot be undone.')) e.preventDefault();
        }}
        className="rounded-lg bg-[color:var(--danger)] px-2 py-1 text-xs font-medium text-white disabled:opacity-60"
      >
        {pending ? '…' : 'Confirm'}
      </button>
      {state.status === 'error' && (
        <span role="alert" className="text-xs text-[color:var(--danger)]">
          {state.message}
        </span>
      )}
    </form>
  );
}
