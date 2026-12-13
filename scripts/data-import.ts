/**
 * Import an organization export into the database at DATABASE_URL (e.g. Supabase).
 *
 *   DATABASE_URL=… npm run data:import -- --file .data/exports/x.json          DRY RUN (changes nothing)
 *   DATABASE_URL=… npm run data:import -- --file .data/exports/x.json --yes    apply (single transaction)
 *   … --allow-missing-users   import even if some referenced users have no account in the target
 *
 * Never deletes, never overwrites. Run `npm run db:migrate -- --yes` against the
 * target first, and have every user sign up in the target (Supabase Auth) so
 * accounts can be matched by email.
 */
import "./load-env";
import { readFileSync } from "node:fs";
import { importOrganization, type OrgExport } from "../src/lib/db/transfer";

async function main() {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--file");
  const file = i >= 0 ? argv[i + 1] : undefined;
  if (!file) throw new Error("Usage: npm run data:import -- --file <export.json> [--yes] [--allow-missing-users]");
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Set DATABASE_URL to the target database (it is never printed).");
  const yes = argv.includes("--yes");
  const data = JSON.parse(readFileSync(file, "utf8")) as OrgExport;
  const { PostgresDatabase } = await import("../src/lib/db/postgres");
  const db = new PostgresDatabase(url, { max: 1 });
  try {
    const plan = await importOrganization(db, data, { dryRun: !yes, allowMissingUsers: argv.includes("--allow-missing-users") });
    console.log(`Organization: ${plan.organization.name} (${plan.organization.slug})`);
    for (const [t, n] of Object.entries(plan.counts)) if (n) console.log(`  ${t}: ${n}`);
    if (plan.missingUsers.length) console.log(`Users without an account in the target: ${plan.missingUsers.join(", ")}`);
    if (plan.problems.length) {
      console.error("\nCannot import:");
      for (const p of plan.problems) console.error(`  - ${p}`);
      process.exitCode = 2;
    } else if (plan.applied) {
      console.log("\nImported successfully.");
    } else {
      console.log("\nDry run OK: nothing was changed. Re-run with --yes to import.");
    }
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
