import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div>
      <h1 className="font-display text-3xl text-ink">Sign in</h1>
      <p className="mb-6 mt-1 text-sm text-ink-muted">Access your venture studio command center.</p>
      <LoginForm next={next} />
    </div>
  );
}
