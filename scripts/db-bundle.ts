/**
 * Regenerates the dashboard-SQL-editor files from supabase/migrations:
 *
 *   supabase/bundle/initial_schema.sql        everything in one transaction (computer)
 *   supabase/bundle/parts/part-N-of-M.sql     the same, in small ordered parts (phone)
 *
 *   npm run db:bundle
 *
 * Writes files only; connects to nothing. See src/lib/db/bundle.ts.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildMigrationBundle, buildMigrationParts } from "../src/lib/db/bundle";

const root = process.cwd();
const dir = path.join(root, "supabase", "bundle");
mkdirSync(path.join(dir, "parts"), { recursive: true });
writeFileSync(path.join(dir, "initial_schema.sql"), buildMigrationBundle(root));
// Replace only our own generated part files.
for (const f of readdirSync(path.join(dir, "parts"))) if (/^part-\d+-of-\d+\.sql$/.test(f)) rmSync(path.join(dir, "parts", f));
const parts = buildMigrationParts(root);
for (const p of parts) writeFileSync(path.join(dir, "parts", `part-${p.part}-of-${p.of}.sql`), p.sql);
console.log(`Wrote supabase/bundle/initial_schema.sql and ${parts.length} parts:`);
for (const p of parts) console.log(`  part-${p.part}-of-${p.of}.sql  ${Buffer.byteLength(p.sql)} bytes${p.completes.length ? `  completes ${p.completes.join(", ")}` : ""}`);
