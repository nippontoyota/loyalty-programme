'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { customerLoginAction, customerSignupAction, type LoginState, type SignupState } from '../actions';
import { PasswordField } from '../../components/password-field';

const initialSignupState: SignupState = { status: 'idle' };
const initialLoginState: LoginState = { status: 'idle' };

const fieldClass =
  'w-full rounded-lg border border-border bg-surface px-4 py-2.5 text-base outline-none focus:border-brand-accent focus:ring-1 focus:ring-brand-accent';
const labelClass = 'mb-1 block text-sm font-medium text-brand-navy';

export function AuthForm() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');

  return (
    <div>
      <div className="mb-5 flex rounded-lg border border-border p-1 text-sm font-medium">
        <button
          type="button"
          onClick={() => setMode('login')}
          className={`flex-1 rounded-md py-1.5 transition ${mode === 'login' ? 'bg-brand-navy text-white' : 'text-foreground/60'}`}
        >
          Log in
        </button>
        <button
          type="button"
          onClick={() => setMode('signup')}
          className={`flex-1 rounded-md py-1.5 transition ${mode === 'signup' ? 'bg-brand-navy text-white' : 'text-foreground/60'}`}
        >
          Create account
        </button>
      </div>
      {mode === 'login' ? <LoginForm /> : <SignupForm />}
    </div>
  );
}

function LoginForm() {
  const [state, formAction, pending] = useActionState(customerLoginAction, initialLoginState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div>
        <label htmlFor="mobile" className={labelClass}>
          Mobile number
        </label>
        <input
          id="mobile"
          name="mobile"
          type="tel"
          autoComplete="tel"
          required
          defaultValue={state.mobile}
          placeholder="+91 98765 43210"
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="password" className={labelClass}>
          Password
        </label>
        <PasswordField id="password" name="password" required autoComplete="current-password" className={fieldClass} />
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
        {pending ? 'Signing in…' : 'Log in'}
      </button>
    </form>
  );
}

function SignupForm() {
  const [state, formAction, pending] = useActionState(customerSignupAction, initialSignupState);

  if (state.status === 'pending_review') {
    return (
      <div role="status" className="flex flex-col gap-4">
        <div className="rounded-lg bg-[color:var(--warning)]/10 p-4 text-sm text-[color:var(--warning)]">
          {state.message}
        </div>
        <Link
          href="/dashboard"
          className="rounded-lg bg-brand-navy px-4 py-2.5 text-center font-medium text-white transition hover:bg-brand-navy-light"
        >
          Continue to dashboard
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div>
        <label htmlFor="name" className={labelClass}>
          Full name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          required
          defaultValue={state.name}
          placeholder="As on your service records"
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="signup-mobile" className={labelClass}>
          Mobile number
        </label>
        <input
          id="signup-mobile"
          name="mobile"
          type="tel"
          autoComplete="tel"
          required
          defaultValue={state.mobile}
          placeholder="+91 98765 43210"
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor="signup-password" className={labelClass}>
          Password
        </label>
        <PasswordField id="signup-password" name="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
        <p className="mt-1 text-xs text-foreground/50">At least 8 characters.</p>
      </div>
      <div>
        <label htmlFor="confirmPassword" className={labelClass}>
          Confirm password
        </label>
        <PasswordField id="confirmPassword" name="confirmPassword" required minLength={8} autoComplete="new-password" className={fieldClass} />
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
        {pending ? 'Creating account…' : 'Create account'}
      </button>

      <p className="text-center text-xs text-foreground/60">
        We&apos;ll match you to your Nippon Toyota service records using your mobile number.
      </p>
    </form>
  );
}
