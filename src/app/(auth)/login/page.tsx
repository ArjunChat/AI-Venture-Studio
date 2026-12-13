import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <div>
      <h1 className="font-display text-3xl text-ink">Sign in</h1>
      <p className="mb-6 mt-1 text-sm text-ink-muted">Access your venture studio command center.</p>
      {error === "link" ? (
        <p role="alert" className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          That email link is invalid or has expired. If you already confirmed your address, sign in below.
        </p>
      ) : null}
      <LoginForm next={next} />
    </div>
  );
}
