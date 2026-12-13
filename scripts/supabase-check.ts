/**
 * Read-only Supabase project check — changes nothing, prints no secrets.
 *
 *   npm run supabase:check
 *
 * Uses NEXT_PUBLIC_SUPABASE_URL + the publishable key (from .env.local or the
 * shell) and, when set, DATABASE_URL. It verifies:
 *   1. configuration: key kinds (a secret key in a NEXT_PUBLIC_ variable fails),
 *      project refs match, connection-string shape (transaction pooler, :6543);
 *   2. Supabase Auth: reachable, email sign-in on, sign-up / confirmation /
 *      anonymous-sign-in settings, JWT signing algorithm;
 *   3. Data API exposure: every VentureOS table is read (GET only) AS AN
 *      ANONYMOUS CALLER and must return no rows;
 *   4. database (only with DATABASE_URL): connects, confirms Supabase, lists
 *      applied / pending migrations. Read-only queries only.
 * Exit code 1 if any check FAILS.
 */
import "./load-env";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  classifySupabaseKey,
  describeDatabaseUrl,
  isPrivilegedSupabaseKey,
  projectRefFromDatabaseUrl,
  projectRefFromSupabaseUrl,
  publicSupabaseKey,
} from "../src/lib/config/supabase-keys";

type Level = "PASS" | "WARN" | "FAIL" | "INFO";
let failures = 0;
function report(level: Level, msg: string) {
  if (level === "FAIL") failures++;
  console.log(`${level.padEnd(4)}  ${msg}`);
}

/** Public tables the migrations create (parsed, so new tables are covered automatically). */
export function migrationTables(rootDir = process.cwd()): string[] {
  const dir = path.join(rootDir, "supabase", "migrations");
  const names = new Set<string>();
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql"))) {
    const sql = readFileSync(path.join(dir, f), "utf8");
    for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_]+)/gi)) names.add(m[1]);
  }
  return [...names].sort();
}

async function fetchJson(url: string, key: string) {
  // GET only: this script never writes to the project.
  const res = await fetch(url, {
    method: "GET",
    headers: { apikey: key },
    signal: AbortSignal.timeout(15_000),
  });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

async function checkHttp(url: string, key: string) {
  console.log("\n== Supabase Auth ==");
  try {
    const h = await fetchJson(`${url}/auth/v1/health`, key);
    if (h.status === 200) report("PASS", `Auth reachable (${(h.body as { version?: string })?.version ?? "version unknown"})`);
    else report("FAIL", `Auth health returned HTTP ${h.status}`);
  } catch (e) {
    report("FAIL", `Auth not reachable: ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  const s = await fetchJson(`${url}/auth/v1/settings`, key);
  if (s.status === 200) {
    const b = s.body as { external?: Record<string, boolean>; disable_signup?: boolean; mailer_autoconfirm?: boolean };
    report(b.external?.email ? "PASS" : "FAIL", `Email/password sign-in ${b.external?.email ? "enabled" : "DISABLED (the app needs it)"}`);
    report(b.external?.anonymous_users ? "WARN" : "PASS", `Anonymous sign-ins ${b.external?.anonymous_users ? "ENABLED (not needed; turn off)" : "disabled"}`);
    report(b.mailer_autoconfirm ? "WARN" : "PASS", `Email confirmation ${b.mailer_autoconfirm ? "OFF (anyone can sign up with any address)" : "required"}`);
    report(
      "INFO",
      b.disable_signup
        ? "Supabase sign-up is CLOSED project-wide (only invited/existing users can sign in)"
        : "Supabase sign-up is OPEN — restrict with SIGNUP_ALLOWED_EMAILS / SIGNUPS_DISABLED, or close it in the dashboard once your accounts exist",
    );
  } else report("WARN", `Could not read auth settings (HTTP ${s.status})`);
  const j = await fetchJson(`${url}/auth/v1/.well-known/jwks.json`, key);
  const algs = ((j.body as { keys?: { alg?: string }[] })?.keys ?? []).map((k) => k.alg ?? "?");
  report("INFO", algs.length ? `JWT signing keys: ${algs.join(", ")} (the app validates sessions via Supabase Auth; no JWT secret needed)` : "No public JWT signing keys published (legacy shared-secret signing)");

  console.log("\n== Data API exposure (as an anonymous caller) ==");
  let exposed = 0;
  let checked = 0;
  for (const t of migrationTables()) {
    const r = await fetchJson(`${url}/rest/v1/${t}?select=*&limit=1`, key);
    checked++;
    if (r.status === 200 && Array.isArray(r.body) && r.body.length > 0) {
      exposed++;
      report("FAIL", `public.${t}: anonymous caller received rows`);
    } else if (r.status === 200) {
      report("WARN", `public.${t}: readable by anon role but returned no rows (grants should deny anon)`);
    }
  }
  if (!exposed) report("PASS", `${checked} tables probed: no anonymous data access (tables not yet created count as safe)`);
}

async function checkDatabase(dbUrl: string) {
  console.log("\n== Database (read-only) ==");
  const { PostgresDatabase } = await import("../src/lib/db/postgres");
  const { bundlePartsProgress, pendingMigrations } = await import("../src/lib/db/migrate");
  const db = new PostgresDatabase(dbUrl, { max: 1 });
  try {
    const supa = await db.isSupabase();
    report(supa ? "PASS" : "WARN", supa ? "Connected; target is a Supabase project" : "Connected; target does NOT look like Supabase");
    const parts = await bundlePartsProgress(db);
    if (parts && parts.done < parts.of) report("FAIL", `SQL-editor parts only partly applied: ${parts.done} of ${parts.of} (next: part ${parts.done + 1})`);
    else if (parts) report("PASS", `Schema created with the SQL-editor parts (${parts.done} of ${parts.of})`);
    const pending = await pendingMigrations(db, { applyLocalShim: false });
    if (pending.length) {
      report("INFO", `${pending.length} pending migration(s): ${pending.map((m) => m.version).join(", ")}`);
      report("INFO", "Preview with `npm run db:migrate`; apply only after approval with `npm run db:migrate -- --yes`.");
    } else report("PASS", "All migrations applied");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    report("FAIL", `Database connection failed: ${msg.replace(/postgres(ql)?:\/\/[^\s]+/gi, "<connection string>")}`);
  } finally {
    await db.close().catch(() => {});
  }
}

async function main() {
  console.log("== Configuration ==");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const key = publicSupabaseKey({
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  const ref = projectRefFromSupabaseUrl(url);
  if (!url) report("FAIL", "NEXT_PUBLIC_SUPABASE_URL is not set");
  else report(ref ? "PASS" : "WARN", ref ? `Project ref: ${ref}` : "NEXT_PUBLIC_SUPABASE_URL is not a *.supabase.co URL");
  for (const name of ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
    if (isPrivilegedSupabaseKey(process.env[name])) report("FAIL", `${name} holds a SECRET/service-role key — remove and rotate it`);
  }
  const kind = classifySupabaseKey(key);
  if (!key) report("FAIL", "No browser key: set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  else if (kind === "publishable" || kind === "legacy-anon") report("PASS", `Browser key kind: ${kind}`);
  else if (kind === "unknown") report("WARN", "Browser key format not recognised");
  for (const name of ["SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
    if (process.env[name]) report("WARN", `${name} is set but VentureOS never uses it — keep it out of this app's environment (and out of Vercel)`);
  }
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) report("WARN", "DATABASE_URL not set — the app needs the Supabase transaction-pooler connection string");
  else {
    const d = describeDatabaseUrl(dbUrl);
    report(d.kind === "transaction-pooler" ? "PASS" : "WARN", `DATABASE_URL: ${d.host}:${d.port} (${d.kind}${d.kind === "transaction-pooler" ? "" : "; recommended: transaction pooler on port 6543"})`);
    const dbRef = projectRefFromDatabaseUrl(dbUrl);
    if (ref && dbRef && ref !== dbRef) report("FAIL", "DATABASE_URL belongs to a different project than NEXT_PUBLIC_SUPABASE_URL");
    else if (ref && dbRef) report("PASS", "DATABASE_URL and NEXT_PUBLIC_SUPABASE_URL are the same project");
  }

  if (url && key && !isPrivilegedSupabaseKey(key)) await checkHttp(url, key);
  if (dbUrl) await checkDatabase(dbUrl);
  console.log(`\n${failures ? `${failures} check(s) FAILED.` : "No failures."}`);
  process.exitCode = failures ? 1 : 0;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
