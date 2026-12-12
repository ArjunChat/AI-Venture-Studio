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
