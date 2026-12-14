import { describe, expect, it } from "vitest";
import { assembleBlueprint, blueprintInputsSchema, blueprintMarkdown, BLUEPRINT_SECTIONS, EMPTY_INPUTS, peakCashNeed, type BlueprintSourceData } from "@/lib/venture/blueprint";
import { generateProductDevelopment, DELIVERABLE_KIND_KEYS, entitySpec, openApiSpec, schemaSql, deliverableMarkdown } from "@/lib/venture/product";
import { buildMvpPackage, checkGherkin, checkOpenApi, checkSqlRls, checkSqlSafety, deploymentReadiness, implementationPlan, runStaticChecks, generateArtifacts } from "@/lib/venture/mvp";
import { checkArtifact, scanForSecrets, validateArtifactPath, MAX_ARTIFACT_BYTES } from "@/lib/venture/artifacts";
import { analyzeGraph, dependentsOf } from "@/lib/venture/graph";
import { generateOperationsDocs, OPERATIONS_KIND_KEYS } from "@/lib/venture/operations";
import { assessLaunch, canAttest, LAUNCH_ITEMS, type LaunchFacts } from "@/lib/venture/launch";
import { canTransition, cascadeCancel, onJobFailure, preflight, resolveJobs, retryDelaySeconds, DEFAULT_RETRY, PIPELINE_STEPS, type JobView } from "@/lib/venture/orchestration";
import { executionPortfolio, executionStage, type ExecutionInput } from "@/lib/venture/dashboard";
import { analyzeRevenueModel } from "@/lib/gtm/revenue";

const SRC = "https://example.org/interviews";

function emptySource(): BlueprintSourceData {
  return {
    venture: { name: "Empty Co", description: null, targetCustomer: null, businessModelText: null },
    opportunity: null, businessModel: null, businessModelSource: null, customer: null, strategy: null,
    competitors: [], customerEvidence: [], evaluation: null, openAssumptions: [], validationExperiments: [], growthExperiments: [],
    channels: [], revenue: null, inputs: EMPTY_INPUTS,
  };
}

function richSource(): BlueprintSourceData {
  const revenue = analyzeRevenueModel({ modelType: "subscription", horizonMonths: 12, scenarios: { base: { pricePerMonth: 49, startingCustomers: 0, newCustomersPerMonth: 10, monthlyChurnPct: 3, grossMarginPct: 80, cacUsd: 200, fixedCostsPerMonth: 5000 } } });
  return {
    venture: { name: "Dock Planner", description: "Dock scheduling", targetCustomer: "Warehouse managers", businessModelText: null },
    opportunity: { title: "Dock scheduling", problemStatement: "Trucks wait hours at docks", targetCustomer: "Warehouse managers", proposedSolution: "A booking calendar for docks", monetizationModel: "Monthly subscription" },
    businessModel: "b2b_saas", businessModelSource: "plan",
    customer: {
      icp: { description: "Mid-size warehouses with 5+ docks", mustHave: [], disqualifiers: [], basis: "research_backed", sources: [SRC] },
      segments: [{ name: "3PL warehouses", basis: "assumption" }], personas: [], stakeholders: [],
      pains: [{ text: "Detention fees from waiting trucks", basis: "research_backed", sources: [SRC] }], triggers: [],
      wtp: [{ segment: "3PL", statement: "Would pay per dock", priceLowUsd: 30, priceHighUsd: 80, unit: "per dock per month", basis: "research_backed", sources: [SRC] }],
      objections: [], alternatives: [],
    },
    strategy: { sections: { value_proposition: { text: "Cut truck waiting time", basis: "hypothesis" }, positioning: { text: "For warehouse managers…", basis: "assumption" } }, pricingApproach: "per_seat", primaryChannels: [] },
    competitors: [{ name: "Spreadsheets", type: "substitute", weaknesses: "No booking for carriers" }],
    customerEvidence: [{ id: "e1", title: "Interview with a 3PL manager", status: "verified" }],
    evaluation: { version: 2, redFlags: [{ label: "Competition", score: 3 }], missingInformation: [], costEstimate: { buildUsdMin: 20000, buildUsdMax: 40000, monthlyUsd: 500 } },
    openAssumptions: ["Carriers will use the booking link"],
    validationExperiments: [{ title: "Landing page test", status: "completed", outcome: "supported" }],
    growthExperiments: [],
    channels: [{ channel: "outbound_email", status: "approved", score: 3.8 }],
    revenue: { name: "Base plan", analysis: revenue },
    inputs: blueprintInputsSchema.parse({
      capabilities: ["Carriers book a dock slot", "Managers see the daily dock schedule"],
      entities: ["Dock", "Booking"],
      nonFunctional: ["Pages load in under 2 seconds"],
      platforms: ["Web"],
      risks: ["Carrier adoption"],
      launchMilestones: [{ title: "Pilot with 3 warehouses", targetDate: "2027-03-01" }],
    }),
  };
}

// ---------------------------------------------------------------------------
describe("blueprint engine", () => {
  it("leaves every section missing when nothing is known (no invention)", () => {
    const b = assembleBlueprint(emptySource());
    expect(b.sections).toHaveLength(BLUEPRINT_SECTIONS.length);
    expect(b.sections).toHaveLength(16);
    const filled = b.sections.filter((s) => s.items.length);
    // Only the risk section may hold derived items; with no inputs it is empty too.
    expect(filled).toHaveLength(0);
    expect(b.counts.missing).toBe(16);
    expect(b.completeness).toBe(0);
    for (const s of b.sections) expect(s.missing.length).toBeGreaterThan(0);
  });

  it("assembles from existing records with bases and sources", () => {
    const b = assembleBlueprint(richSource());
    const sec = (k: string) => b.sections.find((s) => s.key === k)!;
    expect(sec("problem_statement")).toMatchObject({ status: "complete", items: [{ basis: "record", source: "opportunity" }] });
    expect(sec("target_customer").items[0]).toMatchObject({ basis: "research_backed", source: "gtm.customer.icp" });
    expect(sec("pricing_hypotheses").status).toBe("complete");
    expect(sec("pricing_hypotheses").items.some((i) => i.text.includes("$30–$80"))).toBe(true);
    expect(sec("value_proposition")).toMatchObject({ status: "draft" }); // hypothesis only
    expect(sec("capital_requirements").items.some((i) => i.basis === "computed")).toBe(true);
    expect(sec("product_requirements").status).toBe("complete");
    expect(sec("launch_roadmap").items[0].text).toContain("2027-03-01");
    expect(sec("major_risks").items.map((i) => i.text)).toEqual(expect.arrayContaining(["Red flag: Competition scored 3/10", "Carrier adoption"]));
    expect(b.completeness).toBeGreaterThan(0.5);
    expect(blueprintMarkdown(b, 1)).toContain("Venture blueprint v1");
  });

  it("uses playbook steps only as templates for the roadmap", () => {
    const s = richSource();
    s.inputs = { ...s.inputs, launchMilestones: [] };
    const b = assembleBlueprint(s);
    const road = b.sections.find((x) => x.key === "launch_roadmap")!;
    expect(road.items.every((i) => i.basis === "template")).toBe(true);
    expect(road.status).toBe("draft");
    expect(road.missing[0]).toMatch(/target dates/);
  });

  it("validates inputs", () => {
    expect(() => blueprintInputsSchema.parse({ entities: ["drop table x;"] })).toThrow();
    expect(blueprintInputsSchema.parse({}).capabilities).toEqual([]);
  });

  it("computes peak cash need only from a full projection", () => {
    const full = richSource().revenue!.analysis;
    expect(peakCashNeed(full)).toBeGreaterThan(0);
    const partial = analyzeRevenueModel({ modelType: "subscription", horizonMonths: 12, scenarios: { base: { pricePerMonth: 10 } } });
    expect(peakCashNeed(partial)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("product development", () => {
  const pd = generateProductDevelopment(assembleBlueprint(richSource()));

  it("produces all 11 deliverables", () => {
    expect(pd.deliverables.map((d) => d.kind)).toEqual(DELIVERABLE_KIND_KEYS);
    for (const d of pd.deliverables) expect(deliverableMarkdown(d)).toContain(`# ${d.title}`);
  });

  it("derives requirements only from listed capabilities, entities and the platform baseline", () => {
    expect(pd.requirements.map((r) => r.source)).toEqual(["blueprint.capability", "blueprint.capability", "blueprint.entity", "blueprint.entity", "platform_baseline", "platform_baseline"]);
    expect(pd.stories).toHaveLength(pd.requirements.length);
    expect(pd.stories[0]).toMatchObject({ requirementId: "FR-1", soThat: "Cut truck waiting time" });
  });

  it("marks missing inputs instead of inventing", () => {
    const empty = generateProductDevelopment(assembleBlueprint(emptySource()));
    expect(empty.requirements).toHaveLength(0);
    expect(empty.missing.join(" ")).toMatch(/capabilities/);
    expect(empty.deliverables.find((d) => d.kind === "database_schema")!.missing[0]).toMatch(/No key entities/);
    expect(empty.tasks.map((t) => t.key)).toEqual(["T-setup"]);
  });

  it("names entities safely", () => {
    expect(entitySpec("Delivery Category")).toMatchObject({ table: "delivery_categories", path: "/delivery-categories", schema: "DeliveryCategory" });
    expect(entitySpec("Box").table).toBe("boxes");
  });

  it("builds an acyclic task graph covering every requirement", () => {
    const g = analyzeGraph(pd.tasks);
    expect(g.ok).toBe(true);
    const covered = new Set(pd.tasks.flatMap((t) => t.requirementIds));
    for (const r of pd.requirements) expect(covered.has(r.id)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("artifact safety", () => {
  it("rejects unsafe paths", () => {
    for (const p of ["/etc/passwd", "../x.md", "a/../b.md", "a\\b.md", ".git/config", "a/.ssh/id.txt", "x.exe", "a//b.md", "C:/x.md", "a b.md"]) expect(validateArtifactPath(p)).not.toBeNull();
    for (const p of ["README.md", "db/migrations/001_init.sql", ".env.example", "tests/features/us-1.feature"]) expect(validateArtifactPath(p)).toBeNull();
  });

  it("detects secret-shaped content without echoing it", () => {
    const fake = ["sk", "live", "abcdefghijklmnopqrstuvwx"].join("_");
    const aws = "AKIA" + "ABCDEFGHIJKLMNOP";
    const pem = "-----BEGIN " + "PRIVATE KEY-----";
    const conn = "postgres://user:" + "hunter22" + "@db.example.com/app";
    const assign = "password = " + "Tr0ub4dor&3x";
    const f = scanForSecrets([fake, aws, pem, conn, assign].join("\n"));
    expect(f.map((x) => x.rule)).toEqual(expect.arrayContaining(["stripe_key", "aws_access_key", "private_key", "connection_string_password", "password_assignment"]));
    for (const x of f) expect(x.preview).toContain("[redacted");
    expect(f.some((x) => x.preview.includes("hunter22"))).toBe(false);
  });

  it("does not flag variable names or env references", () => {
    expect(scanForSecrets("AUTH_SECRET=\nDATABASE_URL=\npassword: process.env.DB_PASSWORD\napiKey = ${API_KEY}")).toEqual([]);
  });

  it("blocks oversized artifacts", () => {
    expect(checkArtifact({ path: "a.md", kind: "plan", content: "x".repeat(MAX_ARTIFACT_BYTES + 1) }).pathError).toMatch(/exceeds/);
  });
});

// ---------------------------------------------------------------------------
describe("MVP factory and static checks", () => {
  const pd = generateProductDevelopment(assembleBlueprint(richSource()));
  const input = { ventureName: "Dock Planner", requirements: pd.requirements, stories: pd.stories, entities: pd.entities, tasks: pd.tasks };

  it("generates a clean package whose checks all pass", () => {
    const { artifacts, report } = buildMvpPackage(input);
    expect(artifacts.map((a) => a.path)).toEqual(expect.arrayContaining(["README.md", "db/migrations/001_init.sql", "api/openapi.json", ".env.example", "tests/features/us-1.feature", "docs/tasks/t-setup.md"]));
    expect(artifacts.every((a) => a.scan.status === "clean" && !a.pathError)).toBe(true);
    expect(report.checks.filter((c) => c.status !== "pass")).toEqual([]);
    expect(report.status).toBe("passed");
    expect(report.codeGeneration.available).toBe(false);
    expect(report.disclaimer).toMatch(/did not compile, run or deploy/);
  });

  it("env template carries names only", () => {
    const env = generateArtifacts(input).find((a) => a.path === ".env.example")!;
    for (const line of env.content.split("\n").filter((l) => l && !l.startsWith("#"))) expect(line).toMatch(/^[A-Z_]+=$/);
  });

  it("fails checks on broken artifacts", () => {
    expect(checkOpenApi("{").status).toBe("fail");
    const spec = openApiSpec("X", [entitySpec("Dock")]) as { paths: Record<string, Record<string, unknown>> };
    delete (spec.paths["/docks/{id}"] as Record<string, unknown>).parameters;
    expect(checkOpenApi(JSON.stringify(spec)).findings.join(" ")).toMatch(/not declared/);
    expect(checkOpenApi(JSON.stringify({ openapi: "3.1.0", info: { title: "x", version: "1" }, paths: { "/a": { get: { responses: { "200": { $ref: "#/components/schemas/Nope" } } } } } })).findings.join(" ")).toMatch(/Unresolved/);
    expect(checkSqlRls("create table t (id int);").status).toBe("fail");
    expect(checkSqlRls(schemaSql([entitySpec("Dock")])).status).toBe("pass");
    expect(checkSqlSafety("drop table x;").status).toBe("fail");
    expect(checkSqlSafety("create policy p on t using (true);").status).toBe("fail");
    expect(checkSqlSafety("grant select on t to anon;").status).toBe("fail");
    expect(checkSqlSafety("-- drop table x;\ncreate table y(id int);").status).toBe("pass");
    expect(checkGherkin([{ path: "a.feature", content: "Feature: x\n  Scenario: y\n    Given a\n    Then b" }]).findings[0]).toMatch(/no When/);
  });

  it("detects a planted secret, missing coverage and a cyclic task graph", () => {
    const arts = generateArtifacts(input).map(checkArtifact);
    arts.push(checkArtifact({ path: "docs/leak.md", kind: "instructions", content: "token " + "ghp_" + "a".repeat(30) }));
    const tasks = [...input.tasks.filter((t) => t.key !== "T-tests"), { key: "T-x", title: "x", kind: "feature" as const, description: "", dependsOn: ["T-y"], requirementIds: ["FR-99"] }, { key: "T-y", title: "y", kind: "feature" as const, description: "", dependsOn: ["T-x"], requirementIds: [] }];
    const r = runStaticChecks({ ...input, tasks, stories: input.stories.slice(1) }, arts);
    const s = Object.fromEntries(r.checks.map((c) => [c.key, c.status]));
    expect(s).toMatchObject({ secrets_scan: "fail", task_graph: "fail", story_coverage: "fail", requirements_traceability: "fail" });
    expect(r.status).toBe("failed");
  });

  it("plans phases in dependency order", () => {
    const p = implementationPlan(input.tasks);
    expect(p.ok).toBe(true);
    expect(p.phases[0].tasks).toEqual(["T-setup"]);
  });

  it("never reports deployment readiness without approval and external tests", () => {
    const { report } = buildMvpPackage(input);
    const base = { report, externalTests: null, tasks: { total: 5, done: 5, blocked: 0 }, deploymentApproved: false };
    const r1 = deploymentReadiness(base);
    expect(r1.ready).toBe(false);
    expect(r1.items.find((i) => i.key === "code_compiled_and_tested")!.status).toBe("unverified");
    expect(deploymentReadiness({ ...base, externalTests: { status: "passed", recordedAt: "x" }, deploymentApproved: true }).ready).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("business operations", () => {
  it("drafts all 7 documents and marks unknowns", () => {
    const docs = generateOperationsDocs(assembleBlueprint(richSource()), { partnersCount: 0 });
    expect(docs.map((d) => d.kind)).toEqual(OPERATIONS_KIND_KEYS);
    expect(docs.find((d) => d.kind === "partnership_process")!.missing).toEqual(["No partner candidates recorded yet"]);
    const empty = generateOperationsDocs(assembleBlueprint(emptySource()));
    expect(empty.find((d) => d.kind === "onboarding_workflow")!.missing.length).toBe(3);
    expect(empty.find((d) => d.kind === "sales_process")!.missing.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
describe("launch readiness", () => {
  const allGood: LaunchFacts = {
    tasks: { total: 4, done: 4, blocked: 0 },
    checks: { secrets_scan: "pass", sql_rls: "pass", openapi_valid: "pass" },
    externalTests: "passed",
    opsKinds: [...OPERATIONS_KIND_KEYS],
    revenue: { exists: true, missingInputs: 0 },
    researchBackedWtp: true, kpisWithTargets: 2, gtmStrategyReady: true, channelsApproved: 1, launchApproval: "approved",
  };

  it("documentation alone never completes an item", () => {
    const a = assessLaunch({ ...allGood });
    expect(a.items.find((i) => i.key === "operations_docs")!.status).toBe("unverified");
    expect(a.items.find((i) => i.key === "onboarding_flow")!.status).toBe("unverified");
    expect(a.launchReady).toBe(false);
  });

  it("is launch-ready only with every item completed/n.a. and approval", () => {
    const atts = LAUNCH_ITEMS.filter((i) => i.attestable).map((i) => ({ itemKey: i.key, status: "completed" as const, note: "checked" }));
    const notAttestable = ["operations_docs", "onboarding_flow", "support_procedures"];
    // Those three stay unverified: documents need proof that cannot be attested via VentureOS records.
    const a = assessLaunch(allGood, atts);
    expect(a.items.filter((i) => i.status !== "completed").map((i) => i.key).sort()).toEqual([...notAttestable].sort());
    expect(a.launchReady).toBe(false);
  });

  it("rejects invalid attestations and never overrides a blocked item", () => {
    expect(canAttest("static_checks", "completed")).toMatch(/cannot be completed/);
    expect(canAttest("launch_approval", "not_applicable")).toMatch(/cannot be marked/);
    expect(canAttest("payments_live", "not_applicable")).toBeNull();
    expect(canAttest("nope", "completed")).toMatch(/Unknown/);
    const a = assessLaunch({ ...allGood, launchApproval: "rejected" }, [{ itemKey: "launch_approval", status: "completed", note: "x" }]);
    expect(a.items.find((i) => i.key === "launch_approval")!.status).toBe("blocked");
    expect(a.blockers.length).toBe(1);
  });

  it("reports blocked tests and checks", () => {
    const a = assessLaunch({ ...allGood, externalTests: "failed", checks: { secrets_scan: "fail" } });
    expect(a.items.find((i) => i.key === "automated_tests")!.status).toBe("blocked");
    expect(a.items.find((i) => i.key === "no_secrets")!.status).toBe("blocked");
    expect(a.byArea.find((x) => x.area === "testing")!.status).toBe("blocked");
  });
});

// ---------------------------------------------------------------------------
describe("orchestration", () => {
  const jobs = (over: Partial<Record<string, Partial<JobView>>> = {}): JobView[] =>
    PIPELINE_STEPS.map((s) => ({ key: s.key, state: "pending", dependsOn: [...s.dependsOn], attempts: 0, requiresApproval: false, approved: false, ...over[s.key] }));

  it("promotes only jobs whose dependencies succeeded", () => {
    const u = resolveJobs(jobs());
    expect(u).toEqual([{ key: "blueprint", to: "ready", reason: "Dependencies succeeded" }]);
    const u2 = resolveJobs(jobs({ blueprint: { state: "succeeded" } }));
    expect(u2.map((x) => x.key).sort()).toEqual(["business_operations", "product_development"]);
  });

  it("holds approval-gated jobs and releases them once approved", () => {
    expect(resolveJobs(jobs({ blueprint: { requiresApproval: true } }))[0]).toMatchObject({ to: "awaiting_approval" });
    expect(resolveJobs(jobs({ blueprint: { state: "awaiting_approval", requiresApproval: true, approved: true } }))[0]).toMatchObject({ to: "ready" });
  });

  it("blocks dependents of a failed job, transitively", () => {
    const u = resolveJobs(jobs({ blueprint: { state: "failed" } }));
    expect(u.every((x) => x.to === "blocked")).toBe(true);
    expect(u.map((x) => x.key)).toHaveLength(5);
  });

  it("retries with exponential backoff, then fails", () => {
    expect(retryDelaySeconds(DEFAULT_RETRY, 1)).toBe(30);
    expect(retryDelaySeconds(DEFAULT_RETRY, 3)).toBe(120);
    expect(retryDelaySeconds(DEFAULT_RETRY, 99)).toBe(900);
    expect(onJobFailure(1, DEFAULT_RETRY, true, "boom")).toMatchObject({ to: "retry_scheduled", delaySeconds: 30 });
    expect(onJobFailure(3, DEFAULT_RETRY, true, "boom").to).toBe("dead_letter");
    expect(onJobFailure(1, DEFAULT_RETRY, false, "boom").to).toBe("failed");
  });

  it("enforces transitions and cascades cancellation", () => {
    expect(canTransition("succeeded", "running")).toBe(false);
    expect(canTransition("ready", "running")).toBe(true);
    expect(cascadeCancel(jobs({ blueprint: { state: "succeeded" } }), "product_development")).toEqual(["mvp_build", "static_checks", "launch_assessment"]);
  });

  it("never allows live model execution at $0", () => {
    expect(preflight("rule_based", { spendLimitUsd: 0, liveProviderConfigured: false }).allowed).toBe(true);
    const live = preflight("live_model", { spendLimitUsd: 0, liveProviderConfigured: true });
    expect(live).toMatchObject({ allowed: false, retryable: false });
    expect(live.reason).toMatch(/\$0/);
    expect(preflight("live_model", { spendLimitUsd: 100, liveProviderConfigured: true }).allowed).toBe(false);
  });

  it("detects cycles in graphs", () => {
    const g = analyzeGraph([{ key: "a", dependsOn: ["b"] }, { key: "b", dependsOn: ["a"] }, { key: "c", dependsOn: [] }]);
    expect(g.ok).toBe(false);
    expect(g.cycle).toEqual(["a", "b"]);
    expect(dependentsOf([{ key: "a", dependsOn: [] }, { key: "b", dependsOn: ["a"] }, { key: "c", dependsOn: ["b"] }], "a")).toEqual(["b", "c"]);
  });
});

// ---------------------------------------------------------------------------
describe("execution dashboard", () => {
  const base: ExecutionInput = {
    ventureId: "v", ventureName: "V", ventureStatus: "building", blueprint: null, deliverables: { total: 0, accepted: 0 }, tasks: { total: 0, done: 0, blocked: 0 },
    lastCheck: null, opsDocs: 0, launch: null, gtmReadiness: null, jobs: { failed: 0, blocked: 0, awaitingApproval: 0 }, pendingApprovals: 0, budget: { buildUsdMin: null, buildUsdMax: null, peakCashNeedUsd: null },
  };
  it("derives stages and blockers without allocating capital", () => {
    expect(executionStage(base)).toBe("no_blueprint");
    expect(executionStage({ ...base, blueprint: { version: 1, completeness: 0.5 } })).toBe("blueprint");
    expect(executionStage({ ...base, blueprint: { version: 1, completeness: 0.5 }, tasks: { total: 3, done: 3, blocked: 0 } })).toBe("launch_preparation");
    const p = executionPortfolio([{ ...base, blueprint: { version: 1, completeness: 1 }, tasks: { total: 3, done: 1, blocked: 1 }, pendingApprovals: 2 }]);
    expect(p.rows[0].blockers).toEqual(["1 task(s) blocked"]);
    expect(p.totals).toMatchObject({ blocked: 1, approvalsRequired: 2, openTasks: 2 });
    expect(p.caveat).toMatch(/does not allocate capital/);
    expect(JSON.stringify(p)).not.toMatch(/allocat(ed|ion)Usd/);
  });
});
