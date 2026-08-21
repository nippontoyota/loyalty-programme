'use client';

import { logoutAction } from '../app/actions';

export function LogoutButton() {
  return (
    <form action={logoutAction}>
      <button
        type="submit"
        className="rounded-lg border border-white/20 px-3 py-1.5 text-sm text-white/90 transition hover:bg-white/10"
      >
        Log out
      </button>
    </form>
  );
}
