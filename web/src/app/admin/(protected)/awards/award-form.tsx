'use client';

import { useActionState, useState, useTransition } from 'react';
import { awardPointsAction, searchCustomerCandidatesAction, type AwardPointsState, type CustomerNameSearchResult } from './actions';
import type { StaffAwardCategory } from '../../../../lib/data/staff-award-roles';

const initialState: AwardPointsState = { status: 'idle' };

export function AwardForm({ categories }: { categories: StaffAwardCategory[] }) {
  const [state, formAction, pending] = useActionState(awardPointsAction, initialState);
  // Controlled so the category doesn't reset to the top option after a
  // successful award — staff often process several of the same category
  // back to back during a shift.
  const [eventType, setEventType] = useState<string>(categories[0]?.eventType ?? '');
  // Preserved across a failed lookup (e.g. a mistyped mobile number) so
  // the whole form doesn't have to be re-typed on retry.
  const [mobile, setMobile] = useState('');
  const [reference, setReference] = useState('');

  const [nameQuery, setNameQuery] = useState('');
  const [candidates, setCandidates] = useState<CustomerNameSearchResult[] | null>(null);
  const [searching, startSearch] = useTransition();

  function runNameSearch() {
    startSearch(async () => {
      const results = await searchCustomerCandidatesAction(nameQuery);
      setCandidates(results);
    });
  }

  return (
    <form action={formAction} className="max-w-lg space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-brand-navy">Customer mobile number</label>
        <input
          name="mobile"
          type="tel"
          autoComplete="tel"
          required
          value={mobile}
          onChange={(e) => setMobile(e.target.value)}
          placeholder="+91 98765 43210"
          className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
        />
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-brand-navy">Category</label>
        <select
          name="eventType"
          required
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
        >
          {categories.map((c) => (
            <option key={c.eventType} value={c.eventType}>
              {c.label} — {c.points} pts
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-brand-navy">Reference</label>
        <input
          name="reference"
          type="text"
          required
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          placeholder="Referral ID, policy number, retail invoice number, etc."
          className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
        />
        <p className="mt-1 text-xs text-foreground/50">
          Required — prevents the same event being awarded twice. Use whatever documentation you have on hand.
        </p>
      </div>

      {state.status !== 'idle' && (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`text-sm ${state.status === 'error' ? 'text-[color:var(--danger)]' : 'text-[color:var(--success)]'}`}
        >
          {state.message}
        </p>
      )}

      {state.offerNameSearch && (
        <div className="rounded-lg border border-border bg-background p-3">
          <label className="mb-1 block text-sm font-medium text-brand-navy">Search by name instead</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
              placeholder="Customer name"
              className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={searching || !nameQuery.trim()}
              onClick={runNameSearch}
              className="rounded-lg bg-brand-navy px-3 py-2 text-sm font-medium text-white disabled:opacity-60"
            >
              {searching ? 'Searching…' : 'Search'}
            </button>
          </div>
          {candidates && (
            <ul className="mt-2 space-y-1">
              {candidates.length === 0 && <li className="text-xs text-foreground/50">No matches.</li>}
              {candidates.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setMobile(c.primaryMobile);
                      setCandidates(null);
                      setNameQuery('');
                    }}
                    className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-foreground/80 hover:bg-surface"
                  >
                    <span className="font-medium text-brand-navy">{c.name}</span> — {c.primaryMobile}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <button
        type="submit"
        disabled={pending}
        onClick={(e) => {
          if (!confirm('Award these points now?')) e.preventDefault();
        }}
        className="rounded-lg bg-brand-navy px-5 py-2.5 text-sm font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Awarding…' : 'Award points'}
      </button>
    </form>
  );
}
