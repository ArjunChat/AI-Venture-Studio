/**
 * Database migrations — safe by default.
 *
 *   npm run db:migrate                 local PGlite (.data/pglite): apply pending
 *   npm run db:migrate -- --status     list applied / pending, change nothing
 *
 *   DATABASE_URL=… npm run db:migrate              remote: DRY RUN (lists pending, changes nothing)
 *   DATABASE_URL=… npm run db:migrate -- --yes     remote: apply pending migrations
 *
 * Safety rules:
 *  - Remote databases are never changed without --yes.
 *  - A pending migration containing DROP TABLE / TRUNCATE / DELETE FROM /
 *    DROP COLUMN is refused unless --allow-destructive is also given.
 *  - The local Supabase-compat shim is never applied to a Supabase project.
 *  - Each migration runs in its own transaction; a failure rolls it back.
 * Stop `npm run dev` before targeting local PGlite (single process per directory).
 */
import "./load-env";
import path from "node:path";
import { bundlePartsProgress, findDestructiveStatements, pendingMigrations, runMigrations } from "../src/lib/db/migrate";
import type { Database } from "../src/lib/db/types";

const args = new Set(process.argv.slice(2));
const STATUS = args.has("--status");
const YES = args.has("--yes");
const ALLOW_DESTRUCTIVE = args.has("--allow-destructive");

function describeTarget(url: string) {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || "5432"}${u.pathname}`; // never print credentials
  } catch {
    return "(unparseable DATABASE_URL)";
  }
}

async function run(db: Database, label: string, applyLocalShim: boolean, remote: boolean) {
  const pending = await pendingMigrations(db, { applyLocalShim });
  console.log(`Target: ${label}`);
  const parts = await bundlePartsProgress(db);
  if (parts && parts.done < parts.of) {
    console.error(`The SQL-editor parts are only partly applied (${parts.done} of ${parts.of}). Finish them (next: part ${parts.done + 1}) before using this runner.`);
    process.exitCode = 2;
    return;
  }
  if (parts) console.log(`Schema was created with the SQL-editor parts (${parts.done} of ${parts.of}).`);
  console.log(pending.length ? `Pending migrations (${pending.length}):` : "No pending migrations.");
  for (const m of pending) console.log(`  - ${m.version}`);
  if (STATUS || !pending.length) return;

  const destructive = pending.flatMap((m) => findDestructiveStatements(m.sql).map((s) => `${m.version}: ${s}`));
  if (destructive.length && !ALLOW_DESTRUCTIVE) {
    console.error("Refusing: pending migrations contain data-destroying statements:");
    for (const d of destructive) console.error(`  ${d}`);
    console.error("Back up the database, review them, then re-run with --allow-destructive.");
    process.exitCode = 2;
    return;
  }
  if (remote && !YES) {
    console.log("\nDry run: nothing was changed. Re-run with --yes to apply.");
    return;
  }
  const done = await runMigrations(db, { applyLocalShim, log: console.log });
  console.log(`Applied ${done.length} migration(s).`);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { PostgresDatabase } = await import("../src/lib/db/postgres");
    const db = new PostgresDatabase(url, { max: 1 });
    try {
      const supabase = await db.isSupabase();
      const wantShim = process.env.DB_APPLY_LOCAL_SHIM === "true";
      if (supabase && wantShim) throw new Error("DB_APPLY_LOCAL_SHIM must not be used with a Supabase project (it provides its own auth schema).");
      await run(db, `${describeTarget(url)}${supabase ? " (Supabase)" : ""}`, wantShim && !supabase, true);
    } finally {
      await db.close();
    }
    return;
  }
  const { PGliteDatabase } = await import("../src/lib/db/pglite");
  const dir = path.resolve(process.env.PGLITE_DATA_DIR || ".data/pglite");
  const db = await PGliteDatabase.open(dir);
  try {
    await run(db, `local PGlite at ${dir}`, true, false);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
