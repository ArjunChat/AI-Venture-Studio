/** Same-site relative path, or "/" — prevents open redirects via ?next=. */
export function safeRedirectPath(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
