/**
 * Live validation demo (Stage E): one complete pass from real public data to
 * a portfolio decision.
 *
 *   npm run validation:demo                                  (default terms)
 *   npm run validation:demo -- "prior authorization" "invoice reconciliation"
 *   npm run validation:demo -- --simulate "prior authorization"
 *   npm run validation:demo -- --data-dir .data/validation-demo "prior authorization"
 *
 * REAL steps (free public APIs, no key, no model, $0):
 *   1. Discovery: Hacker News, GitHub issues, Stack Overflow and the Federal
 *      Register are queried by the real background worker.
 *   2. Assessment: market data, demand, competition, sizing and ranking.
 *   3. Validation starts for the top-ranked candidates (at most three).
 *   4. Evidence review: claims classified, sources de-duplicated, conflicts
 *      and stale items flagged.
 *   5. Customer validation plan: profile (facts vs assumptions), hypotheses,
 *      the interview guide and the sample size.
 *   6. Experiment design: the recommended experiments are PREPARED, never
 *      run; their approval gates are listed.
 *   7. Portfolio comparison: 17 criteria, shortlist, pilot recommendation or
 *      "none ready". With public data alone the honest answer is "none ready".
 *
 * SIMULATED steps (only with --simulate, clearly labelled): to show the pilot
 * recommendation, the script records SIMULATED interviews, SIMULATED letters
 * of intent and a SIMULATED experiment result for the top candidate, then
 * compares again. Those records are labelled "SIMULATED" in the database and
 * on screen. They are not evidence and must never be presented as such.
 *
 * Nothing is sent, published, charged or signed. No one is contacted. The
 * database is in memory and discarded on exit, unless --data-dir names a
 * PGlite directory (then `PGLITE_DATA_DIR=<dir> npm run dev` shows it in the
 * app; log in as the printed demo user). It never reads DATABASE_URL.
 */
import path from "node:path";
import { PGliteDatabase } from "../src/lib/db/pglite";
import { runMigrations } from "../src/lib/db/migrate";
import { setDbForTesting } from "../src/lib/db";
import { addMemberLocal, createOrganization, registerLocalUser } from "../src/lib/services/accounts";
import { setWebRetrieval } from "../src/lib/services/research";
import { createSource, getDiscoveryOverview } from "../src/lib/services/discovery";
import { getPortfolio } from "../src/lib/services/assessments";
import { decideApproval } from "../src/lib/services/approvals";
import { updateExperiment } from "../src/lib/services/intelligence";
import {
  createValidationExperiment, getCandidateValidation, recordCommercialEvidence, recordInterview, requestValidationExperimentApproval, runSelection, startValidation,
} from "../src/lib/services/validation";
import { APPROVAL_GATE_LABELS } from "../src/lib/customer-validation/experiments";
import { Worker } from "../src/lib/worker/worker";
import { resetDiscoverySchedulerForTests } from "../src/lib/worker/discovery-handlers";
import type { AuthContext } from "../src/lib/auth/types";

const args = process.argv.slice(2);
const simulate = args.includes("--simulate");
const di = args.indexOf("--data-dir");
const dataDir = di >= 0 ? args[di + 1] : undefined;
const terms = args.filter((a, i) => !a.startsWith("--") && !(di >= 0 && i === di + 1) && a.trim().length >= 3).slice(0, 3);
const TERMS = terms.length ? terms : ["invoice reconciliation", "prior authorization"];
const line = (s = "") => console.log(s);
const h = (s: string) => line(`\n=== ${s} ===`);

async function main() {
  line(`VentureOS validation demo — terms: ${TERMS.map((t) => `"${t}"`).join(", ")}${simulate ? " — with SIMULATED customer evidence" : ""}`);
  const db = await PGliteDatabase.open(dataDir);
  await runMigrations(db, { applyLocalShim: true, rootDir: path.resolve(__dirname, "..") });
  setDbForTesting(db);

  const stamp = Date.now();
  // A throwaway local account in a throwaway database; not a secret.
  const password = "validation-demo-password";
  const user = await registerLocalUser({ email: `validation-demo-${stamp}@example.test`, password, fullName: "Validation Demo Owner" });
  const org = await createOrganization(user, { name: "Validation Demo" });
  const owner: AuthContext = { userId: user.id, email: user.email, fullName: "Validation Demo Owner", orgId: org.id, orgName: "Validation Demo", orgSlug: org.slug, role: "owner" };
  const analystEmail = `validation-analyst-${stamp}@example.test`;
  await addMemberLocal(owner, { email: analystEmail, fullName: "Validation Demo Analyst", role: "analyst", password });
  const analystId = await db.withService(async (tx) => (await tx.query<{ id: string }>(`select id from auth.users where email = $1`, [analystEmail]))[0].id);
  const analyst: AuthContext = { ...owner, userId: analystId, email: analystEmail, fullName: "Validation Demo Analyst", role: "analyst" };

  // 1–2. REAL: discovery and assessment on the background worker.
  h("1–2. Discovery and assessment (REAL public data)");
  await setWebRetrieval(owner, true);
  for (const [connectorId, label] of [["hacker_news", "Hacker News"], ["github_issues", "GitHub issues"], ["stack_exchange", "Stack Overflow"], ["federal_register", "Federal Register"]] as const) {
    await createSource(owner, { connectorId, label: `${label} demo`, terms: TERMS });
  }
  const w = new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 120, shutdownGraceMs: 0 } });
  await w.start({ loop: false });
  const drain = async () => {
    for (let i = 0; i < 40; i++) {
      resetDiscoverySchedulerForTests();
      await w.tick();
      await w.drain();
      const left = await db.withService((tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending', 'leased', 'retry_scheduled')`));
      if (i > 0 && !left[0].n) break;
      if (left[0].n) await new Promise((r) => setTimeout(r, 500));
    }
  };
  await drain();
  const o = await getDiscoveryOverview(owner);
  for (const c of o.cycles) {
    const r = (c.stages.retrieve ?? {}) as Record<string, unknown>;
    line(`  ${String(c.status).padEnd(9)} ${c.sourceLabel}: ${r.requests ?? 0} request(s), ${r.failed ?? 0} failed, ${r.created ?? 0} new item(s)${c.error ? ` — ${c.error}` : ""}`);
  }
  line(`  Items ${o.counts.items} · signals ${o.signals.length} · candidates ${o.candidates.length}`);
  const pf = await getPortfolio(owner);
  pf.entries.forEach((e, n) => line(`  #${n + 1} ${e.title} — ${e.tierLabel}`));
  const picks = pf.entries.slice(0, 3);
  if (!picks.length) { line("\nNo candidate came out of discovery for these terms; nothing to validate. Try other terms."); await w.stop(); await db.close(); return; }

  // 3. REAL: start validation (prepares the plan; contacts no one).
  h("3. Validation started (REAL decision records)");
  for (const p of picks) {
    await startValidation(analyst, p.id, { reason: `Demo: ranked #${pf.entries.indexOf(p) + 1} on public evidence; customer evidence needed` });
    line(`  Under validation: ${p.title}`);
  }

  for (const p of picks) {
    const v = await getCandidateValidation(owner, p.id);
    h(`4. Evidence review — ${p.title} (REAL public evidence)`);
    line(`  ${v.review.items.length} item(s); ${v.review.independentPublicSources} independent public source(s); ${v.review.duplicates.length} duplicate(s) counted once; ${v.review.stale.length} stale; ${v.review.conflicts.length} conflict(s).`);
    for (const c of v.review.claims) line(`  [${c.classification}] ${c.statement} — ${c.independentSources} independent source(s)${c.toStrengthen ? ` · to strengthen: ${c.toStrengthen}` : ""}`);
    line(`  ${v.review.note}`);

    h(`5. Customer validation plan — ${p.title} (DERIVED from the evidence; nothing sent)`);
    if (v.programme) {
      for (const [k, f] of Object.entries(v.programme.icp)) {
        if (Array.isArray(f)) line(`  segments: ${f.map((x) => `${x.label}${x.establishments != null ? ` (${x.establishments.toLocaleString("en-US")} establishments) [${x.basis}]` : ` [${x.basis}]`}`).join("; ") || "Unknown"}`);
        else line(`  ${k}: ${f.value ?? "Unknown"} [${f.basis}]${f.validateBy ? ` — validate: ${f.validateBy}` : ""}`);
      }
      for (const x of v.programme.hypotheses) line(`  Hypothesis (${x.status}) ${x.label}: ${x.statement}`);
      line(`  Interview guide: ${v.programme.questions.length} non-leading questions, e.g.`);
      for (const q of v.programme.questions.slice(0, 4)) line(`    ${q.n}. ${q.question}`);
      line(`  Sample: ${v.programme.sampleSize.target} interviews, at least ${v.programme.sampleSize.minimumAccounts} accounts — ${v.programme.sampleSize.rationale}`);
    }

    h(`6. Experiment design — ${p.title} (PREPARED, not run)`);
    for (const type of v.nextExperiments.slice(0, 2)) {
      const { id } = await createValidationExperiment(analyst, p.id, { type });
      const x = (await getCandidateValidation(owner, p.id)).experiments.find((e) => e.id === id)!;
      const gates = ([["needsExternalContact", "external_communication"], ["needsPublishing", "publishing"], ["needsSpending", "spending"], ["needsCommitment", "commercial_commitment"], ["needsPersonalData", "personal_data"]] as const).filter(([k]) => x[k]).map(([, g]) => APPROVAL_GATE_LABELS[g]);
      line(`  ${x.title} [${x.type}] ≤ $${x.estCostMaxUsd} · ${x.durationDays} days · sample ${x.sampleSize ?? "—"}`);
      line(`    Hypothesis: ${x.hypothesis}`);
      line(`    Success: ${x.successCriteria}`);
      line(`    Failure: ${x.failureCriteria}`);
      line(`    Needs approval before it can run: ${gates.join("; ") || "none"}`);
    }
    const c = v.competition;
    line(`  Competition (from sources): ${c.cards.length} alternative(s) named; intensity ${c.intensity.band}; categories with none: ${c.missingCategories.join(", ") || "—"}.`);
  }

  // 7. REAL: comparison on real data.
  h("7. Portfolio comparison (REAL data only)");
  const real = await runSelection(analyst, {});
  printSelection(real.selection);

  if (simulate) {
    const top = picks[0];
    h(`SIMULATED customer evidence for "${top.title}" — NOT EVIDENCE`);
    line("  The records below are invented to show the pilot path. Each is labelled SIMULATED in the database.");
    const today = new Date().toISOString().slice(0, 10);
    const accounts = ["A", "B", "C", "D", "E", "F", "G", "H"].map((x) => `SIMULATED account ${x}`);
    for (const [i, acct] of accounts.entries()) {
      await recordInterview(analyst, top.id, {
        interviewDate: today, intervieweeRole: i % 3 === 0 ? "Head of operations (SIMULATED)" : "Operations lead (SIMULATED)", accountLabel: acct,
        problemConfirmed: i === 7 ? "partially" : "confirmed", frequency: "daily", urgency: "high", budget: "has_budget", authority: i % 3 === 0 ? "decision_maker" : "influencer",
        currentSolution: "SIMULATED: spreadsheets and manual follow-up", existingSpendUsdPerYear: i < 4 ? 2400 : undefined,
        statements: "SIMULATED statement — not said by anyone.", objections: "",
      });
    }
    for (const acct of accounts.slice(0, 2)) {
      await recordCommercialEvidence(owner, top.id, { kind: "letter_of_intent", accountLabel: acct, amountUsd: 3000, period: "annual", reference: "SIMULATED — no document exists", description: "SIMULATED letter of intent — not signed by anyone" });
    }
    const { id: exp } = await createValidationExperiment(analyst, top.id, { type: "customer_discovery", title: "SIMULATED interview round" });
    const { approvalId } = await requestValidationExperimentApproval(analyst, exp);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "SIMULATED approval for the demo; nobody is contacted" });
    await updateExperiment(analyst, exp, { status: "running" });
    await updateExperiment(analyst, exp, { status: "completed", outcome: "supported", results: "SIMULATED: 8 accounts, 7 confirmed the problem.", conclusion: "SIMULATED conclusion — not a finding." });
    line(`  Recorded ${accounts.length} SIMULATED interviews, 2 SIMULATED LOIs and 1 SIMULATED completed experiment.`);
    h("7b. Portfolio comparison WITH SIMULATED evidence (illustration only)");
    const sim = await runSelection(analyst, {});
    printSelection(sim.selection);
    const r = sim.selection.recommendation;
    if (r) {
      line(`\n  Pilot recommendation (rests on SIMULATED evidence; awaiting an admin decision):`);
      line(`  Thesis: ${r.thesis}`);
      line(`  Target customer: ${r.targetCustomer}`);
      line(`  Problem: ${r.problem}`);
      line(`  Commercial opportunity: ${r.commercialOpportunity}`);
      line(`  Positioning: ${r.positioning}`);
      line(`  Business model: ${r.businessModel}`);
      line(`  Market evidence: ${r.marketEvidence.join(" | ")}`);
      line(`  MVP scope: ${r.mvpScope.join(" | ")}`);
      line(`  Go-to-market: ${r.goToMarket.join(" | ")}`);
      line(`  Operating costs: ${r.operatingCosts.map((c) => `${c.item} $${c.monthlyUsd}/mo`).join(" | ")}`);
      line(`  Assumptions: ${r.assumptions.join(" | ")}`);
      line(`  Risks: ${r.risks.join(" | ")}`);
      line(`  Milestones: ${r.milestones.map((m) => `wk ${m.byWeek} ${m.label}`).join(" | ")}`);
      line(`  Reasons to proceed: ${r.reasonsToProceed.join(" | ")}`);
      line(`  Reasons to reject: ${r.reasonsToReject.join(" | ")}`);
      line(`  Needs approval: ${r.requiresApproval.join(" | ")}`);
    }
  }

  await w.stop();
  const ai = await db.withService((tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.ai_invocations`));
  const sent = await db.withService((tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.approvals where status = 'approved'`));
  line(`\nModel calls: ${ai[0].n}. Cost: $0. Messages sent: 0. Approvals granted: ${sent[0].n}${simulate ? " (SIMULATED)" : ""}.`);
  if (dataDir) line(`Kept in ${dataDir}. View it with PGLITE_DATA_DIR=${dataDir} npm run dev, logging in as ${user.email} with the demo password "${password}".`);
  else line("The database is discarded on exit.");
  await db.close();
}

function printSelection(s: Awaited<ReturnType<typeof runSelection>>["selection"]) {
  for (const c of s.compared) line(`  ${c.title}: ${c.readiness} · weighted ${c.weighted ?? "—"} · ${c.coverage.scored}/${c.coverage.total} scored, ${c.coverage.firstHand} first-hand · gates met ${c.gates.filter((g) => g.met).length}/${c.gates.length}`);
  line(`  Shortlist: ${s.shortlist.map((x) => `#${x.rank} ${x.title}`).join(" · ") || "—"}`);
  line(`  Outcome: ${s.outcome === "pilot_recommended" ? `PILOT RECOMMENDED — ${s.recommendation!.title}` : "NONE READY"}`);
  if (s.noneReadyReason) line(`  ${s.noneReadyReason}`);
  for (const n of s.nextSteps) line(`  Next: ${n}`);
}

main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
