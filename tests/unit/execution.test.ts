import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIMITS, MAX_LIMITS, leakedSecretNames, parseTap, planCommands, resolveLimits, sandboxEnv, sanitizeOutput, summarizeRun, validateCommand,
  type CommandResult,
} from "@/lib/execution/sandbox-policy";
import { DEFAULT_WORKER_CONFIG, effectiveWorkerStatus, freeSlots, isStale, jobTimeoutSeconds, recoverStale, resolveWorkerConfig, timedOut } from "@/lib/execution/worker-policy";
import { enforce, type EnforcementInput } from "@/lib/execution/enforcement";
import { evaluateBuildRun, evaluateDeliverable, evidenceScore, QUALITY_DIMENSIONS, requirementIdsOf } from "@/lib/execution/quality";
import { agentMetrics, approvalWaitMs, workerUtilization, type AttemptRow } from "@/lib/execution/observability";
import { canTransition, onJobFailure, DEFAULT_RETRY, pipelineProgress, resolveJobs, TERMINAL_STATES } from "@/lib/venture/orchestration";
import { RUNNABLE_PATHS, runnableScaffold } from "@/lib/venture/mvp-code";
import { entitySpec } from "@/lib/venture/product";
import { checkArtifact } from "@/lib/venture/artifacts";

// Secret-shaped strings are assembled at runtime so no literal token is in the repository.
const fakeStripe = ["sk", "live", "Z".repeat(24)].join("_");
const fakeGithub = ["ghp", "A".repeat(30)].join("_");

describe("sandbox command allow-list", () => {
  it("accepts only node syntax checks and the test runner over workspace files", () => {
    expect(validateCommand(["node", "--check", "src/store.js"])).toBeNull();
    expect(validateCommand(["node", "--max-old-space-size=1024", "--test", "--test-reporter=tap", "test/a.test.js", "test/b.test.js"])).toBeNull();
  });

  it.each([
    [["bash", "-c", "id"], /allow-list/],
    [["sh", "x"], /allow-list/],
    [["npm", "install"], /allow-list/],
    [["node", "-e", "process.exit(0)"], /not allowed/],
    [["node", "--eval=1"], /not allowed/],
    [["node", "--require", "src/a.js"], /not allowed/],
    [["node", "--import=data:text/javascript,1", "--test", "test/a.test.js"], /not allowed/],
    [["node", "--inspect", "--test", "test/a.test.js"], /not allowed/],
    [["node", "--test", "../etc/passwd"], /not a workspace source/],
    [["node", "--test", "/etc/passwd"], /not a workspace source/],
    [["node", "--check", "src/../../x.js"], /not a workspace source/],
    [["node", "--test", "src/store.js"], /Only test\//],
    [["node", "--check", "src/a.js", "src/b.js"], /exactly one/],
    [["node", "src/a.js"], /Only syntax checks/],
    [["node", "--check", "--test", "test/a.test.js"], /cannot be combined/],
    [["node"], /at least one/],
  ])("refuses %j", (argv, re) => {
    expect(validateCommand(argv as string[])).toMatch(re);
  });

  it("plans one syntax check per source file and one test run, every command passing validation", () => {
    const cmds = planCommands(["README.md", "src/store.js", "src/validation.js", "test/store.test.js", "api/openapi.json", "test/helper.js"]);
    expect(cmds.filter((c) => c.preset === "syntax_check")).toHaveLength(4);
    const t = cmds.find((c) => c.preset === "unit_tests")!;
    expect(t.argv).toEqual(expect.arrayContaining(["--test", "--test-reporter=tap", "test/store.test.js"]));
    expect(t.argv).not.toContain("test/helper.js");
    for (const c of cmds) expect(validateCommand(c.argv)).toBeNull();
    expect(planCommands(["README.md"])).toEqual([]);
  });
});

describe("sandbox limits and environment", () => {
  it("clamps limits and never enables the network", () => {
    const l = resolveLimits({ timeoutMs: 10 ** 9, memoryMb: 1, cpuSeconds: "x", network: "host" } as never);
    expect(l.timeoutMs).toBe(MAX_LIMITS.timeoutMs);
    expect(l.memoryMb).toBe(256);
    expect(l.cpuSeconds).toBe(DEFAULT_LIMITS.cpuSeconds);
    expect(l.network).toBe("none");
  });

  it("builds the environment from scratch and drops credentials", () => {
    const env = sandboxEnv({ PATH: "/opt/node/bin:/usr/bin", DATABASE_URL: "postgres://x", SUPABASE_SERVICE_ROLE_KEY: "x", AUTH_SECRET: "x", NODE_ENV: fakeStripe, HOME: "/elsewhere", RANDOM: "1" });
    expect(env.PATH).toBe("/opt/node/bin:/usr/bin");
    expect(env.HOME).toBe("/elsewhere");
    expect(env.NODE_ENV).toBe("test");
    expect(Object.keys(env)).not.toEqual(expect.arrayContaining(["DATABASE_URL"]));
    expect(leakedSecretNames(env)).toEqual([]);
    expect(env.RANDOM).toBeUndefined();
    expect(leakedSecretNames({ GITHUB_TOKEN: "x", PATH: "y" })).toEqual(["GITHUB_TOKEN"]);
  });

  it("keeps the tail of long output and redacts secrets before storing it", () => {
    const out = sanitizeOutput(`${"a".repeat(5000)}\nleaked ${fakeStripe} and ${fakeGithub}\n`, 1024);
    expect(out.truncatedBytes).toBeGreaterThan(0);
    expect(Buffer.byteLength(out.text)).toBeLessThanOrEqual(1024 + 64);
    expect(out.text).not.toContain(fakeStripe);
    expect(out.text).not.toContain(fakeGithub);
    expect(out.redactions).toBe(2);
  });
});

describe("test result capture", () => {
  const tap = ["TAP version 13", "# Subtest: a", "ok 1 - a", "not ok 2 - rejects empty", "1..2", "# tests 2", "# suites 0", "# pass 1", "# fail 1", "# skipped 0", "# todo 0"].join("\n");
  it("parses node TAP summaries and failure names", () => {
    expect(parseTap(tap)).toMatchObject({ tests: 2, passed: 1, failed: 1, parsed: true, failures: ["rejects empty"] });
    expect(parseTap("garbage").parsed).toBe(false);
  });

  const r = (status: CommandResult["status"], tests?: CommandResult["tests"]): CommandResult =>
    ({ label: status, preset: tests ? "unit_tests" : "syntax_check", argv: ["node"], status, exitCode: status === "passed" ? 0 : 1, signal: null, durationMs: 1, stdout: "", stderr: "", truncatedBytes: 0, redactions: 0, tests });
  it("the worst command decides, and a run without parsed tests is not a pass", () => {
    expect(summarizeRun([]).status).toBe("refused");
    expect(summarizeRun([r("passed"), r("passed", parseTap(tap.replace("# fail 1", "# fail 0").replace("# pass 1", "# pass 2")))]).status).toBe("passed");
    expect(summarizeRun([r("passed"), r("failed", parseTap(tap))]).status).toBe("failed");
    expect(summarizeRun([r("failed"), r("timed_out")]).status).toBe("timed_out");
    expect(summarizeRun([r("passed"), r("passed", parseTap("no summary"))])).toMatchObject({ status: "failed", reason: /no tests/ });
  });
});

describe("worker policy", () => {
  const now = new Date("2026-12-14T10:00:00Z");
  const view = (over: object = {}) => ({ state: "running" as const, lockedBy: "w1", leaseExpiresAt: new Date(now.getTime() - 1000), attempts: 1, maxAttempts: 3, ...over });

  it("detects expired leases only on running jobs", () => {
    expect(isStale(view(), now)).toBe(true);
    expect(isStale(view({ leaseExpiresAt: new Date(now.getTime() + 1000) }), now)).toBe(false);
    expect(isStale(view({ state: "ready" }), now)).toBe(false);
  });

  it("recovers stale jobs with backoff, then dead-letters them", () => {
    const a = recoverStale(view({ attempts: 1 }), now);
    expect(a.to).toBe("retry_scheduled");
    expect(a.nextAttemptAt!.getTime() - now.getTime()).toBe(DEFAULT_RETRY.baseDelaySeconds * 1000);
    const b = recoverStale(view({ attempts: 2 }), now);
    expect(b.nextAttemptAt!.getTime() - now.getTime()).toBe(DEFAULT_RETRY.baseDelaySeconds * 2000);
    expect(recoverStale(view({ attempts: 3 }), now)).toMatchObject({ to: "dead_letter", nextAttemptAt: null });
  });

  it("marks silent workers lost and bounds the configuration", () => {
    expect(effectiveWorkerStatus({ status: "active", heartbeatAt: new Date(now.getTime() - 5_000) }, now)).toBe("active");
    expect(effectiveWorkerStatus({ status: "active", heartbeatAt: new Date(now.getTime() - 3_600_000) }, now)).toBe("lost");
    expect(effectiveWorkerStatus({ status: "stopped", heartbeatAt: null }, now)).toBe("stopped");
    const c = resolveWorkerConfig({ concurrency: 999, leaseSeconds: 12, heartbeatIntervalMs: 60_000 });
    expect(c.concurrency).toBe(16);
    expect(c.heartbeatIntervalMs).toBeLessThanOrEqual(4_000);
    expect(c.workerStaleSeconds).toBeGreaterThanOrEqual(c.leaseSeconds);
    expect(freeSlots(DEFAULT_WORKER_CONFIG, 5)).toBe(0);
    expect(jobTimeoutSeconds("sandbox_build")).toBe(600);
    expect(jobTimeoutSeconds("blueprint", 99_999)).toBe(3_600);
    expect(timedOut(new Date(now.getTime() - 11_000), 10, now)).toBe(true);
  });
});

describe("dead-letter state", () => {
  it("is terminal, reachable from running and retry, and can be re-queued by a person", () => {
    expect(TERMINAL_STATES).toContain("dead_letter");
    expect(canTransition("running", "dead_letter")).toBe(true);
    expect(canTransition("retry_scheduled", "dead_letter")).toBe(true);
    expect(canTransition("dead_letter", "pending")).toBe(true);
    expect(canTransition("dead_letter", "running")).toBe(false);
    expect(onJobFailure(3, DEFAULT_RETRY, true, "x").to).toBe("dead_letter");
    expect(onJobFailure(1, DEFAULT_RETRY, false, "x").to).toBe("failed");
    expect(pipelineProgress([{ state: "dead_letter" }, { state: "succeeded" }]).failed).toBe(1);
  });

  it("blocks dependants of a dead-lettered job", () => {
    const ups = resolveJobs([
      { key: "a", state: "dead_letter", dependsOn: [], requiresApproval: false, approvalState: null },
      { key: "b", state: "pending", dependsOn: ["a"], requiresApproval: false, approvalState: null },
    ] as never);
    expect(ups.find((u) => u.key === "b")?.to).toBe("blocked");
  });
});

describe("pre-execution enforcement", () => {
  const base: EnforcementInput = {
    action: "pipeline_step", executor: "rule_based", actorRole: "analyst", jobOrgId: "o1", ventureOrgId: "o1", actorOrgId: "o1",
    budget: { emergencyStop: false, paidMonthlyBudgetUsd: 0, liveProviderConfigured: false },
    limits: { runningInOrg: 0, maxRunningPerOrg: 2, sandboxRunsToday: 0, maxSandboxRunsPerDay: 50 },
    approval: { required: false, approved: false },
  };
  const run = (over: Partial<EnforcementInput>) => enforce({ ...base, ...over });

  it("allows a rule-based step for a current analyst at $0", () => {
    const d = run({});
    expect(d.allowed).toBe(true);
    expect(d.checks.find((c) => c.key === "budget")!.detail).toMatch(/\$0/);
  });

  it("refuses removed members, viewers and cross-organization jobs", () => {
    expect(run({ actorRole: null })).toMatchObject({ allowed: false, retryable: false });
    expect(run({ actorRole: "viewer" }).reason).toMatch(/lacks/);
    expect(run({ ventureOrgId: "o2" }).reason).toMatch(/boundary/);
    expect(run({ actorOrgId: "o2" }).allowed).toBe(false);
  });

  it("keeps paid AI blocked and honours the emergency stop", () => {
    expect(run({ executor: "live_model" }).reason).toMatch(/no model provider/);
    expect(run({ executor: "live_model", budget: { emergencyStop: false, paidMonthlyBudgetUsd: 0, liveProviderConfigured: true } }).reason).toMatch(/\$0 AI spending limit/);
    expect(run({ executor: "live_model", budget: { emergencyStop: false, paidMonthlyBudgetUsd: 100, liveProviderConfigured: true } }).allowed).toBe(false);
    expect(run({ executor: "live_model", budget: { emergencyStop: true, paidMonthlyBudgetUsd: 100, liveProviderConfigured: true } }).reason).toMatch(/emergency stop/);
    // The emergency stop is defined for model-calling execution; rule-based steps make no model call.
    expect(run({ budget: { emergencyStop: true, paidMonthlyBudgetUsd: 0, liveProviderConfigured: false } }).allowed).toBe(true);
  });

  it("requires an approved approval and treats only concurrency as retryable", () => {
    expect(run({ approval: { required: true, approved: false } })).toMatchObject({ allowed: false, retryable: false });
    expect(run({ approval: { required: true, approved: true } }).allowed).toBe(true);
    expect(run({ limits: { ...base.limits, runningInOrg: 2 } })).toMatchObject({ allowed: false, retryable: true });
    expect(run({ action: "sandbox_build", sandbox: { available: true, provider: "namespace", reason: "" }, limits: { ...base.limits, sandboxRunsToday: 50 } })).toMatchObject({ allowed: false, retryable: false });
  });

  it("refuses a build when no sandbox is available", () => {
    expect(run({ action: "sandbox_build" }).reason).toMatch(/No usable sandbox/);
    expect(run({ action: "sandbox_build", sandbox: { available: true, provider: "namespace", reason: "" } }).allowed).toBe(true);
  });
});

describe("quality evaluation", () => {
  const section = (basis: string, source?: string) => ({ items: [{ text: "x", basis, source }] });
  it("never counts unverified statements as evidence", () => {
    expect(evidenceScore({ sections: [section("assumption"), section("hypothesis"), section("research_backed")] } as never).score).toBe(0);
    expect(evidenceScore({ sections: [section("record"), section("research_backed", "https://example.org"), section("assumption"), section("template")] } as never).score).toBe(0.5);
  });

  it("scores a deliverable on all eight dimensions and flags unknown references and secrets", () => {
    const r = evaluateDeliverable(
      { kind: "user_stories", category: "product", content: { sections: [{ heading: "A", body: "covers FR-1 and FR-9" }, { heading: "B", body: "**MISSING** nothing" }], missing: ["pricing"] }, bodyMd: `FR-1 FR-9 token ${fakeGithub}`, blueprintVersion: 2 },
      { blueprint: null, requirementIds: ["FR-1", "FR-2"] },
    );
    expect(r.dimensions.map((d) => d.key)).toEqual(QUALITY_DIMENSIONS.map((d) => d.key));
    const get = (k: string) => r.dimensions.find((d) => d.key === k)!;
    expect(get("internal_consistency").findings).toContain("Cites unknown requirement FR-9");
    expect(get("security").status).toBe("fail");
    expect(get("evidence_quality").status).toBe("not_assessed");
    expect(get("requirement_coverage").score).toBe(0.5);
    expect(r.verdict).toBe("needs_revision");
  });

  it("does not assess a build that never executed", () => {
    const r = evaluateBuildRun({ status: "refused", executed: false, tests: null, commands: 0, redactions: 0, workspaceSha256: null, requirementIds: [], testOutput: "" });
    expect(r.dimensions.find((d) => d.key === "technical_validity")!.status).toBe("not_assessed");
    expect(r.verdict).toBe("insufficient_evidence");
    expect(requirementIdsOf({ requirements: [{ id: "FR-1" }, { id: "bad" }] })).toEqual(["FR-1"]);
  });
});

describe("observability", () => {
  const a = (over: Partial<AttemptRow>): AttemptRow => ({ agentKey: "x", stepKey: "s", outcome: "succeeded", durationMs: 100, provider: "rule_based", model: null, tokensIn: null, tokensOut: null, costUsd: null, costStatus: "no_model_call", workerId: "w", ...over });

  it("never sums unknown costs as zero", () => {
    const [m] = agentMetrics([a({}), a({ costStatus: "unknown", provider: "future", outcome: "failed" }), a({ costStatus: "actual", costUsd: 0.25 })], [{ agentKey: "x", attempts: 3, approvalWaitMs: 5000, humanInterventions: 1, state: "succeeded" }]);
    expect(m.cost).toMatchObject({ knownUsd: 0.25, unknownAttempts: 1, actualUsd: 0.25, noModelCallAttempts: 1 });
    expect(m.tokens).toBeNull();
    expect(m.retries).toBe(2);
    expect(m.failed).toBe(1);
    expect(m.avgApprovalWaitMs).toBe(5000);
  });

  it("reports zero tokens only when no model was called", () => {
    expect(agentMetrics([a({}), a({})], [])[0].tokens).toBe(0);
    expect(workerUtilization(500, 1000, 2)).toBe(0.25);
    expect(workerUtilization(1, 0, 1)).toBeNull();
    const t = (s: number) => new Date(1_000_000 + s * 1000);
    expect(approvalWaitMs([{ fromState: "pending", toState: "awaiting_approval", createdAt: t(0) }, { fromState: "awaiting_approval", toState: "ready", createdAt: t(30) }])).toBe(30_000);
    expect(approvalWaitMs([{ fromState: "pending", toState: "ready", createdAt: t(0) }])).toBeNull();
  });
});

describe("runnable MVP scaffold", () => {
  it("generates clean, contained files whose test files are all runnable", () => {
    const files = runnableScaffold('Evil"); process.exit(1); //', [entitySpec("Dock slot"), entitySpec("Carrier")], [], [{ id: "US-1" } as never]);
    expect(files.map((f) => f.path)).toEqual([...RUNNABLE_PATHS]);
    for (const f of files.map(checkArtifact)) {
      expect(f.pathError).toBeFalsy();
      expect(f.scan.status).toBe("clean");
    }
    expect(files.find((f) => f.path === "package.json")!.content).not.toContain("process.exit");
    const tests = planCommands(files.map((f) => f.path)).find((c) => c.preset === "unit_tests")!;
    expect(tests.argv.filter((x) => x.startsWith("test/"))).toHaveLength(4);
  });
});
