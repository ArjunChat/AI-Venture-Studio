import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { Database } from "./types";

export interface MigrationOptions {
  rootDir?: string;
  applyLocalShim: boolean;
  log?: (msg: string) => void;
}

export interface MigrationFile {
  version: string;
  file: string;
  sql: string;
}

export function loadMigrations(rootDir: string, applyLocalShim: boolean): MigrationFile[] {
  const files: MigrationFile[] = [];
  const read = (dir: string, prefix: string) => {
    if (!existsSync(dir)) return;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
      files.push({ version: `${prefix}${f.replace(/\.sql$/, "")}`, file: path.join(dir, f), sql: readFileSync(path.join(dir, f), "utf8") });
    }
  };
  if (applyLocalShim) read(path.join(rootDir, "db", "local"), "local:");
  read(path.join(rootDir, "supabase", "migrations"), "");
  return files;
}

const DESTRUCTIVE = [
  /\bdrop\s+table\b/i,
  /\bdrop\s+schema\b/i,
  /\btruncate\s+(table\s+)?[a-z_."]+/i,
  /\bdelete\s+from\b/i,
  /\balter\s+table\b[^;]*\bdrop\s+column\b/i,
  /\bdrop\s+database\b/i,
];

/**
 * Data-destroying statements in a migration (comments ignored). Statement-level
 * TRUNCATE *triggers* ("before truncate on") are not destructive.
 */
export function findDestructiveStatements(sql: string): string[] {
  const code = sql.replace(/--[^\n]*/g, "").replace(/before\s+truncate\s+on/gi, "");
  return code
    .split(";")
    .map((st) => st.trim())
    .filter((st) => DESTRUCTIVE.some((re) => re.test(st)))
    .map((st) => st.replace(/\s+/g, " ").slice(0, 120));
}

/**
 * Progress of the phone-paste SQL parts (supabase/bundle/parts), if they were
 * used: null when never used. While incomplete, the runner must not apply
 * anything (a migration may be half-applied by design until its last part).
 */
export async function bundlePartsProgress(db: Database): Promise<{ done: number; of: number } | null> {
  const exists = await db.withService((tx) => tx.query<{ t: string | null }>("select to_regclass('app.schema_bundle_progress')::text as t"));
  if (!exists[0]?.t) return null;
  const rows = await db.withService((tx) =>
    tx.query<{ done: number; of: number }>("select coalesce(max(part), 0)::int as done, coalesce(max(of_parts), 0)::int as of from app.schema_bundle_progress"),
  );
  return rows[0] ?? { done: 0, of: 0 };
}

/** Migrations not yet recorded in app.schema_migrations (read-only). */
export async function pendingMigrations(db: Database, opts: Pick<MigrationOptions, "rootDir" | "applyLocalShim">): Promise<MigrationFile[]> {
  const rootDir = opts.rootDir ?? process.cwd();
  const exists = await db.withService((tx) =>
    tx.query<{ t: string | null }>("select to_regclass('app.schema_migrations')::text as t"),
  );
  const applied = exists[0]?.t
    ? new Set((await db.withService((tx) => tx.query<{ version: string }>("select version from app.schema_migrations"))).map((r) => r.version))
    : new Set<string>();
  return loadMigrations(rootDir, opts.applyLocalShim).filter((m) => !applied.has(m.version));
}

/**
 * Applies pending migrations in order, each in its own transaction, recording
 * them in app.schema_migrations. Idempotent.
 */
export async function runMigrations(db: Database, opts: MigrationOptions): Promise<string[]> {
  const log = opts.log ?? (() => {});
  const rootDir = opts.rootDir ?? process.cwd();
  await db.exec(`
    create schema if not exists app;
    create table if not exists app.schema_migrations (
      version text primary key,
      applied_at timestamptz not null default now()
    );
  `);
  const applied = new Set(
    (await db.withService((tx) => tx.query<{ version: string }>("select version from app.schema_migrations"))).map((r) => r.version),
  );
  const done: string[] = [];
  for (const m of loadMigrations(rootDir, opts.applyLocalShim)) {
    if (applied.has(m.version)) continue;
    log(`Applying migration ${m.version}`);
    const escaped = m.version.replace(/'/g, "''");
    await db.exec(`begin;\n${m.sql}\n;insert into app.schema_migrations(version) values ('${escaped}');\ncommit;`);
    done.push(m.version);
  }
  return done;
}
