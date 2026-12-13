import { Wordmark } from "@/components/brand/logo";
import { connection } from "next/server";
import { getEnv } from "@/lib/config/env";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  // Render per request: the auth mode comes from runtime configuration.
  await connection();
  const env = getEnv();
  return (
    <div className="app-backdrop grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-line p-12 lg:flex">
        <Wordmark />
        <div className="max-w-md">
          <p className="mb-4 text-[11px] uppercase tracking-[0.2em] text-gold-muted">Venture studio operating system</p>
          <h2 className="font-display text-4xl leading-tight text-ink">Discover, validate and build ventures — with humans in command of capital.</h2>
          <ul className="mt-8 space-y-3 text-sm text-ink-muted">
            <li className="flex gap-3"><span className="mt-2 size-1.5 rounded-full bg-blue" />Evidence-backed opportunity pipeline</li>
            <li className="flex gap-3"><span className="mt-2 size-1.5 rounded-full bg-violet" />Configurable scoring that separates facts from assumptions</li>
            <li className="flex gap-3"><span className="mt-2 size-1.5 rounded-full bg-gold" />Human approval gates for every consequential decision</li>
          </ul>
        </div>
        <p className="text-xs text-ink-subtle">
          {env.authMode === "local" ? "Local development mode · embedded database · local authentication" : "Supabase authentication"}
        </p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden"><Wordmark /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
