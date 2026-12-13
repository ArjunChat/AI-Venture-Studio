/**
 * Regenerates supabase/bundle/initial_schema.sql from supabase/migrations.
 *
 *   npm run db:bundle
 *
 * Writes a file only; connects to nothing. See src/lib/db/bundle.ts for what
 * the bundle does and when to use it (preferred path: `npm run db:migrate`).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildMigrationBundle } from "../src/lib/db/bundle";

const root = process.cwd();
const out = path.join(root, "supabase", "bundle", "initial_schema.sql");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, buildMigrationBundle(root));
console.log(`Wrote ${path.relative(root, out)}`);
