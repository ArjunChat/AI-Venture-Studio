/**
 * Read-only export of one organization from the LOCAL PGlite database.
 *
 *   npm run data:export                       list organizations
 *   npm run data:export -- --org <slug|id>    write .data/exports/<slug>-<timestamp>.json
 *
 * Stop `npm run dev` first (PGlite allows one process per data directory).
 * The file contains business data but no passwords or secrets; it is written
 * under .data/ (git-ignored). Keep it private.
 */
import "./load-env";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { PGliteDatabase } from "../src/lib/db/pglite";
import { exportOrganization } from "../src/lib/db/transfer";

async function main() {
  const argv = process.argv.slice(2);
  const org = argv[argv.indexOf("--org") + 1] && argv.includes("--org") ? argv[argv.indexOf("--org") + 1] : null;
  const dir = path.resolve(process.env.PGLITE_DATA_DIR || ".data/pglite");
  const db = await PGliteDatabase.open(dir);
  try {
    if (!org) {
      const orgs = await db.withService((tx) => tx.query<{ slug: string; name: string }>("select slug, name from public.organizations order by created_at"));
      console.log(orgs.length ? "Organizations:" : "No organizations found.");
      for (const o of orgs) console.log(`  ${o.slug}  (${o.name})`);
      console.log("\nExport one with: npm run data:export -- --org <slug>");
      return;
    }
    const data = await exportOrganization(db, org);
    const outDir = path.resolve(".data/exports");
    mkdirSync(outDir, { recursive: true });
    const slug = String(data.organization.slug);
    const file = path.join(outDir, `${slug}-${data.exportedAt.replace(/[:.]/g, "-")}.json`);
    writeFileSync(file, JSON.stringify(data, null, 2), { mode: 0o600 });
    console.log(`Exported "${data.organization.name}" to ${file}`);
    for (const t of data.tables) if (t.rows.length) console.log(`  ${t.name}: ${t.rows.length}`);
    console.log(`Users referenced (must exist in the target before import): ${data.users.map((u) => u.email).join(", ") || "none"}`);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
