/**
 * Live discovery demo — one real cycle against free, permitted public APIs.
 *
 *   npm run discovery:demo                       (default terms)
 *   npm run discovery:demo -- "prior authorization" "invoice reconciliation"
 *
 * Runs entirely in-process on a throwaway in-memory PGlite database: it never
 * reads DATABASE_URL, never touches your local or Supabase data and is
 * deleted when the process exits. It creates a demo organization, enables
 * public-source retrieval, adds four sources (Hacker News, GitHub issues,
 * Stack Exchange, Federal Register), then runs the real background worker
 * until the cycles finish and prints what was retrieved, the evidence with
 * provenance, the signals, candidates, their assessments (ten questions) and missions.
 *
 * Cost: $0. No API key, no paid service, no model call. About a dozen HTTPS
 * requests (robots.txt included), rate-limited per host. Works on Windows,
 * macOS and Linux (Node only).
 */
import path from "node:path";
import { PGliteDatabase } from "../src/lib/db/pglite";
import { runMigrations } from "../src/lib/db/migrate";
import { setDbForTesting } from "../src/lib/db";
import { createOrganization, registerLocalUser } from "../src/lib/services/accounts";
import { setWebRetrieval } from "../src/lib/services/research";
import { createSource, getDiscoveryCandidate, getDiscoveryOverview } from "../src/lib/services/discovery";
import { getCandidateAssessment, getPortfolio } from "../src/lib/services/assessments";
import type { Assessment } from "../src/lib/market/assessment";
import { Worker } from "../src/lib/worker/worker";
import { resetDiscoverySchedulerForTests } from "../src/lib/worker/discovery-handlers";

const terms = process.argv.slice(2).filter((t) => t.trim().length >= 3).slice(0, 3);
const TERMS = terms.length ? terms : ["invoice reconciliation", "prior authorization"];

async function main() {
  console.log(`VentureOS discovery demo — terms: ${TERMS.map((t) => `"${t}"`).join(", ")}\n`);
  const db = await PGliteDatabase.open();
  await runMigrations(db, { applyLocalShim: true, rootDir: path.resolve(__dirname, "..") });
  setDbForTesting(db);

  const user = await registerLocalUser({ email: `demo-${Date.now()}@example.test`, password: "demo-password-not-used", fullName: "Discovery Demo" });
  const org = await createOrganization(user, { name: "Discovery Demo" });
  const ctx = { userId: user.id, email: user.email, fullName: "Discovery Demo", orgId: org.id, orgName: "Discovery Demo", orgSlug: org.slug, role: "owner" as const };

  await setWebRetrieval(ctx, true);
  for (const [connectorId, label] of [["hacker_news", "Hacker News"], ["github_issues", "GitHub issues"], ["stack_exchange", "Stack Overflow"], ["federal_register", "Federal Register"]] as const) {
    await createSource(ctx, { connectorId, label: `${label} demo`, terms: TERMS });
  }

  const w = new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 120, shutdownGraceMs: 0 } });
  await w.start({ loop: false });
  const started = Date.now();
  for (let i = 0; i < 40; i++) {
    resetDiscoverySchedulerForTests();
    await w.tick();
    await w.drain();
    const left = await db.withService((tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending', 'leased', 'retry_scheduled')`));
    if (i > 0 && !left[0].n) break;
    if (left[0].n) await new Promise((r) => setTimeout(r, 500));
  }
  const o = await getDiscoveryOverview(ctx);
  await w.stop();

  console.log(`Cycles (${((Date.now() - started) / 1000).toFixed(1)} s):`);
  for (const c of o.cycles) {
    const r = (c.stages.retrieve ?? {}) as Record<string, unknown>;
    console.log(`  ${String(c.status).padEnd(9)} ${c.sourceLabel}: ${r.requests ?? 0} request(s), ${r.failed ?? 0} failed, ${r.created ?? 0} new item(s)${c.error ? ` — ${c.error}` : ""}`);
  }
  const reqs = await db.withService((tx) => tx.query<{ url: string; status: string; robots: string; http_status: number | null }>(
    `select r.url, r.status, r.robots, r.http_status from public.research_sources r join public.research_runs x on x.id = r.run_id where x.mode = 'discovery' order by r.created_at`));
  console.log(`\nRequests logged with provenance (${reqs.length}):`);
  for (const q of reqs) console.log(`  [${q.status}/${q.robots}${q.http_status ? `/${q.http_status}` : ""}] ${q.url.slice(0, 140)}`);
  console.log(`\nItems: ${o.counts.items} (quarantined ${o.counts.quarantined}) · findings: ${o.counts.findings} · competitor observations: ${o.competitors.length}`);
  console.log("\nSignals:");
  for (const s of o.signals.slice(0, 10)) console.log(`  ${s.status.padEnd(9)} ${s.label} — ${s.items} item(s), ${s.origins} independent origin(s), via ${s.connectors.join(", ")}`);
  console.log(`\nCandidates: ${o.candidates.length}`);
  for (const c of o.candidates) {
    const d = await getDiscoveryCandidate(ctx, c.id);
    console.log(`  • ${c.title} [${c.status}] — ${c.sources} source(s), evidence ${c.intelligence?.evidenceQuality.grade}`);
    console.log(`    Missing: ${(c.intelligence?.missingInformation ?? []).slice(0, 3).join("; ")}`);
    for (const e of d.evidence.slice(0, 3)) console.log(`    “${e.quote.slice(0, 120)}” — ${e.sourceUrl} (retrieved ${e.retrievedAt ? new Date(e.retrievedAt).toISOString() : "?"})`);
    for (const m of c.missions) console.log(`    Mission ${m.agentKey}: ${m.status}`);
    const a = (await getCandidateAssessment(ctx, c.id)).assessment?.assessment as Assessment | undefined;
    if (!a) { console.log("    Not assessed."); continue; }
    console.log(`    Assessment: ${a.priority.label} · ${a.profileLabel} · commercial ${a.commercial.band} · demand ${a.demand.score.band}`);
    a.questions.forEach((q, n) => console.log(`    ${n + 1}. ${q.question} → ${q.answer ? q.answer.slice(0, 220) : "Unknown."} [${q.confidence}]`));
  }
  const pf = await getPortfolio(ctx);
  console.log(`\nRanked portfolio: ${pf.entries.map((e, n) => `#${n + 1} ${e.title} (${e.tierLabel})`).join(" · ") || "empty"}`);
  const ai = await db.withService((tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.ai_invocations`));
  console.log(`\nModel calls: ${ai[0].n}. Cost: $0. The database is discarded on exit.`);
  await db.close();
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
