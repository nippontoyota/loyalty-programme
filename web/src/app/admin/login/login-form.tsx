'use client';

import { useActionState } from 'react';
import { adminLoginAction, type AdminLoginState } from '../actions';
import { PasswordField } from '../../../components/password-field';

const initialState: AdminLoginState = { status: 'idle' };

export function LoginForm() {
  const [state, formAction, pending] = useActionState(adminLoginAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium text-brand-navy">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          autoFocus
          defaultValue={state.email}
          placeholder="admin@nippontoyota.com"
          className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium text-brand-navy">
          Password
        </label>
        <PasswordField
          id="password"
          name="password"
          required
          autoComplete="current-password"
          className="w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent"
        />
      </div>

      {state.status === 'error' && (
        <p role="alert" className="text-sm text-[color:var(--danger)]">
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand-navy px-4 py-2.5 font-medium text-white transition hover:bg-brand-navy-light disabled:opacity-60"
      >
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
