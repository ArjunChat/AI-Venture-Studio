import "server-only";
import path from "node:path";
import { getEnv } from "@/lib/config/env";
import { runMigrations } from "./migrate";
import type { Database } from "./types";

export type { Database, Queryable, Row, UserClaims } from "./types";

type GlobalWithDb = typeof globalThis & { __ventureosDb?: Promise<Database> };
const g = globalThis as GlobalWithDb;

async function create(): Promise<Database> {
  const env = getEnv();
  if (env.databaseMode === "postgres") {
    const { PostgresDatabase } = await import("./postgres");
    // Remote databases are migrated explicitly (npm run db:migrate / supabase db push), never on boot.
    // Serverless platforms run many small instances: keep each pool tiny and
    // use Supabase's transaction pooler (port 6543) so connections are shared.
    const max = env.DATABASE_POOL_MAX ?? (process.env.VERCEL ? 1 : 10);
    return new PostgresDatabase(env.DATABASE_URL!, { max });
  }
  const { PGliteDatabase } = await import("./pglite");
  const dir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), env.PGLITE_DATA_DIR);
  const db = await PGliteDatabase.open(dir);
  const applied = await runMigrations(db, { applyLocalShim: true, log: (m) => console.info(`[db] ${m}`) });
  if (applied.length) console.info(`[db] Local PGlite database ready at ${env.PGLITE_DATA_DIR} (${applied.length} migrations applied)`);
  return db;
}

/** Process-wide database singleton (survives Next.js dev hot reloads). */
export function getDb(): Promise<Database> {
  if (!g.__ventureosDb) {
    g.__ventureosDb = create().catch((err) => {
      g.__ventureosDb = undefined;
      throw err;
    });
  }
  return g.__ventureosDb;
}

/** Tests inject an in-memory database. */
export function setDbForTesting(db: Database | undefined) {
  g.__ventureosDb = db ? Promise.resolve(db) : undefined;
}
