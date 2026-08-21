import { redirect } from "next/navigation";
import { getCurrentCustomerContext } from "../../lib/data/current-customer";
import { AuthForm } from "./auth-form";

export default async function LoginPage() {
  // Precise check (real customer_accounts lookup), not proxy.ts's
  // coarse "any Supabase Auth user" gate — an admin session hitting
  // this page shouldn't bounce into the customer dashboard.
  const customer = await getCurrentCustomerContext();
  if (customer) redirect("/dashboard");

  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand-navy text-lg font-semibold text-white">
            NT
          </div>
          <h1 className="text-2xl font-semibold text-brand-navy">Nippon Toyota Loyalty</h1>
          <p className="mt-1 text-sm text-foreground/60">Log in or create your loyalty account</p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm">
          <AuthForm />
        </div>

        <p className="mt-6 text-center text-xs text-foreground/50">
          By continuing, you agree that Nippon Toyota may use your mobile number to link your
          service history to this loyalty account.
        </p>
      </div>
    </main>
  );
}
