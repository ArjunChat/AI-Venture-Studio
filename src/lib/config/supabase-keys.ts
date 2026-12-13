/**
 * Supabase key and URL helpers. Pure (no server-only import) so the proxy,
 * scripts and unit tests can share them. Nothing here ever returns or logs a
 * key value — only its kind.
 *
 * Key kinds (https://supabase.com/docs/guides/api/api-keys):
 *  - "publishable"          sb_publishable_…   safe in the browser (low privilege, RLS applies)
 *  - "secret"               sb_secret_…        server-only, BYPASSES RLS — never used by this app
 *  - "legacy-anon"          JWT, role=anon     safe in the browser (older projects)
 *  - "legacy-service-role"  JWT, role=service_role — BYPASSES RLS — never used by this app
 */
export type SupabaseKeyKind = "publishable" | "secret" | "legacy-anon" | "legacy-service-role" | "unknown";

function decodeJwtRole(key: string): string | null {
  const parts = key.split(".");
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof Buffer !== "undefined" ? Buffer.from(b64, "base64").toString("utf8") : atob(b64);
    const role = (JSON.parse(json) as { role?: unknown }).role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

export function classifySupabaseKey(key: string | undefined | null): SupabaseKeyKind {
  if (!key) return "unknown";
  const k = key.trim();
  if (k.startsWith("sb_publishable_")) return "publishable";
  if (k.startsWith("sb_secret_")) return "secret";
  const role = decodeJwtRole(k);
  if (role === "anon") return "legacy-anon";
  if (role === "service_role") return "legacy-service-role";
  return "unknown";
}

/** True for keys that bypass Row Level Security and must never reach a browser. */
export function isPrivilegedSupabaseKey(key: string | undefined | null): boolean {
  const kind = classifySupabaseKey(key);
  return kind === "secret" || kind === "legacy-service-role";
}

/**
 * The browser-safe key. NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (current Supabase
 * naming) wins; NEXT_PUBLIC_SUPABASE_ANON_KEY is accepted for older projects.
 */
export function publicSupabaseKey(source: { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string; NEXT_PUBLIC_SUPABASE_ANON_KEY?: string }): string | undefined {
  const pick = (v: string | undefined) => (v && v.trim() !== "" ? v.trim() : undefined);
  return pick(source.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ?? pick(source.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/** "abcd" from https://abcd.supabase.co — null for anything else. */
export function projectRefFromSupabaseUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const m = /^([a-z0-9]+)\.supabase\.co$/i.exec(new URL(url).hostname);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * Project ref a Postgres connection string belongs to, when it can be told:
 * pooler user "postgres.<ref>" or direct host "db.<ref>.supabase.co".
 */
export function projectRefFromDatabaseUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const user = decodeURIComponent(u.username);
    const fromUser = /^postgres\.([a-z0-9]+)$/i.exec(user);
    if (fromUser) return fromUser[1].toLowerCase();
    const fromHost = /^db\.([a-z0-9]+)\.supabase\.co$/i.exec(u.hostname);
    return fromHost ? fromHost[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Connection-string shape, described without credentials. */
export function describeDatabaseUrl(url: string): { host: string; port: string; kind: "transaction-pooler" | "session-pooler" | "direct" | "other" } {
  try {
    const u = new URL(url);
    const port = u.port || "5432";
    const host = u.hostname.toLowerCase();
    const kind = host.endsWith(".pooler.supabase.com")
      ? port === "6543"
        ? "transaction-pooler"
        : "session-pooler"
      : /^db\.[a-z0-9]+\.supabase\.co$/.test(host)
        ? "direct"
        : "other";
    return { host, port, kind };
  } catch {
    return { host: "(unparseable)", port: "?", kind: "other" };
  }
}
