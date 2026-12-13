/**
 * Content-Security-Policy for VentureOS (pure; unit-tested).
 *
 * The browser only ever talks to this app's own origin: Supabase Auth calls
 * run server-side (server actions / proxy), so connect-src stays 'self'.
 * Scripts: 'unsafe-inline' is required by Next.js without per-request nonces
 * (see node_modules/next/dist/docs/app/guides/content-security-policy.md);
 * a nonce-based policy is a documented follow-up. Everything else is locked
 * down: no plugins, no framing, no foreign form targets or base URIs.
 */
export function buildCsp(opts: { dev: boolean }): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self' data:",
    `connect-src 'self'${opts.dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "worker-src 'self' blob:",
  ];
  // Only in production: local http://localhost must keep working.
  if (!opts.dev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}
