/**
 * Apply database migrations.
 *   npm run db:migrate            -> local PGlite (.data/pglite) or DATABASE_URL if set
 * Stop `npm run dev` first when targeting the local PGlite directory: PGlite
 * allows a single process per data directory.
 */
import path from "node:path";
import { runMigrations } from "../src/lib/db/migrate";

async function main() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { PostgresDatabase } = await import("../src/lib/db/postgres");
    const db = new PostgresDatabase(url);
    const applyShim = process.env.DB_APPLY_LOCAL_SHIM === "true";
    const done = await runMigrations(db, { applyLocalShim: applyShim, log: console.log });
    console.log(done.length ? `Applied ${done.length} migration(s).` : "Database already up to date.");
    await db.close();
    return;
  }
  const { PGliteDatabase } = await import("../src/lib/db/pglite");
  const dir = path.resolve(process.env.PGLITE_DATA_DIR || ".data/pglite");
  const db = await PGliteDatabase.open(dir);
  const done = await runMigrations(db, { applyLocalShim: true, log: console.log });
  console.log(done.length ? `Applied ${done.length} migration(s) to ${dir}.` : `Local database at ${dir} already up to date.`);
  await db.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
