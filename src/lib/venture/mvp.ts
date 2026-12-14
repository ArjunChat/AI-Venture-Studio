/**
 * MVP Factory (pure, deterministic).
 *
 * VentureOS has no sandboxed code-generation or build environment, so the
 * factory produces STRUCTURED IMPLEMENTATION ARTIFACTS: a migration, an
 * OpenAPI contract, Gherkin acceptance tests, per-task implementation
 * instructions and an environment template (names only). It then runs real
 * static checks over those artifacts. It never claims that product code was
 * compiled, executed or deployed.
 */
import { analyzeGraph } from "./graph";
import { checkArtifact, scanForSecrets, MAX_ARTIFACTS_PER_BUILD, type ArtifactInput, type CheckedArtifact } from "./artifacts";
import { runnableScaffold } from "./mvp-code";
import { featureFile, openApiSpec, schemaSql, type DevTask, type EntitySpec, type Requirement, type Story } from "./product";

export const BUILD_DISCLAIMER =
  "VentureOS generated implementation artifacts and checked them statically. It did not compile, run or deploy any product code. Test results from an external environment must be recorded by a person.";

export const CODE_GENERATION_ENVIRONMENT = { available: false, reason: "No model-based code generation is enabled (the AI spending limit is $0). Implementation artifacts and a small runnable scaffold are produced from templates; the scaffold's tests can be run in the isolated sandbox from the Workspace section." } as const;

export interface MvpInput {
  ventureName: string;
  requirements: Requirement[];
  stories: Story[];
  entities: EntitySpec[];
  tasks: DevTask[];
  /** Env var names the product will need (names only). */
  envNames?: string[];
}

export interface ImplementationPlan {
  phases: { index: number; tasks: string[] }[];
  taskCount: number;
  ok: boolean;
  problems: string[];
}

export function implementationPlan(tasks: readonly DevTask[]): ImplementationPlan {
  const g = analyzeGraph(tasks);
  const problems = [
    ...g.duplicates.map((k) => `Duplicate task ${k}`),
    ...g.missing.map((m) => `${m.key} depends on unknown task ${m.dependsOn}`),
    ...g.selfDependencies.map((k) => `${k} depends on itself`),
    ...(g.cycle.length ? [`Dependency cycle among ${g.cycle.join(", ")}`] : []),
  ];
  return { phases: g.levels.map((tasks, i) => ({ index: i + 1, tasks })), taskCount: tasks.length, ok: g.ok, problems };
}

const DEFAULT_ENV = ["DATABASE_URL", "AUTH_SECRET", "APP_BASE_URL"];

export function generateArtifacts(m: MvpInput): ArtifactInput[] {
  const files: ArtifactInput[] = [];
  const plan = implementationPlan(m.tasks);
  files.push({
    path: "README.md", kind: "plan", traces: [],
    content: [
      `# ${m.ventureName} — MVP implementation package`, "", `> ${BUILD_DISCLAIMER}`, "",
      "## Contents", "- `db/migrations/001_init.sql` — proposed schema with row-level security", "- `api/openapi.json` — API contract", "- `tests/features/*.feature` — acceptance tests", "- `docs/tasks/*.md` — implementation instructions per task", "- `.env.example` — environment variable names (no values)", ...(m.entities.length ? ["- `package.json`, `src/*.js`, `test/*.test.js` — zero-dependency runnable scaffold; run with `node --test` (no install step)"] : []), "",
      "## Phases", ...plan.phases.map((p) => `${p.index}. ${p.tasks.join(", ")}`), "",
      "## Requirements", ...m.requirements.map((r) => `- ${r.id} (${r.priority}): ${r.text}`), "",
    ].join("\n"),
  });
  const sql = schemaSql(m.entities);
  if (sql) files.push({ path: "db/migrations/001_init.sql", kind: "migration", content: sql, traces: m.requirements.filter((r) => r.source !== "blueprint.capability").map((r) => r.id) });
  if (m.entities.length) files.push({ path: "api/openapi.json", kind: "api_spec", content: JSON.stringify(openApiSpec(m.ventureName, m.entities), null, 2) + "\n", traces: m.requirements.filter((r) => r.source === "blueprint.entity").map((r) => r.id) });
  for (const s of m.stories) files.push({ path: `tests/features/${s.id.toLowerCase()}.feature`, kind: "test_spec", content: featureFile(s, m.requirements.find((r) => r.id === s.requirementId)), traces: [s.id, s.requirementId] });
  for (const t of m.tasks) {
    files.push({
      path: `docs/tasks/${t.key.toLowerCase()}.md`, kind: "instructions", traces: [t.key, ...t.requirementIds],
      content: [
        `# ${t.key}: ${t.title}`, "", `Kind: ${t.kind}`, `Depends on: ${t.dependsOn.join(", ") || "nothing"}`, `Covers: ${t.requirementIds.join(", ") || "—"}`, "",
        "## What to build", t.description, "",
        "## Done when",
        ...(t.requirementIds.length ? t.requirementIds.map((id) => `- Every scenario tagged @${id} in tests/features passes`) : ["- The reviewer signs off the task in VentureOS"]),
        "- Typecheck, lint and secret scan pass in CI", "",
        "## Constraints", "- Read credentials from environment variables only; never commit values.", "- Do not deploy or open paid accounts without an approved request in VentureOS.", "",
      ].join("\n"),
    });
  }
  if (m.entities.length) files.push(...runnableScaffold(m.ventureName, m.entities, m.requirements, m.stories));
  const env = [...new Set([...DEFAULT_ENV, ...(m.envNames ?? [])])].filter((n) => /^[A-Z][A-Z0-9_]{1,63}$/.test(n));
  files.push({ path: ".env.example", kind: "config_template", traces: [], content: ["# Variable names only. Set values in your environment or secret manager; never commit them.", ...env.map((n) => `${n}=`), ""].join("\n") });
  return files.slice(0, MAX_ARTIFACTS_PER_BUILD);
}

// ---------------------------------------------------------------------------
// Static checks
// ---------------------------------------------------------------------------
export const CHECKS = [
  { key: "artifact_paths", label: "Artifact paths and sizes are safe" },
  { key: "secrets_scan", label: "No secrets in artifacts" },
  { key: "openapi_valid", label: "OpenAPI document is structurally valid" },
  { key: "sql_rls", label: "Every table has row-level security and a policy" },
  { key: "sql_safety", label: "Migration has no destructive or unsafe statements" },
  { key: "gherkin_structure", label: "Feature files are well-formed Gherkin" },
  { key: "story_coverage", label: "Every requirement has a story with scenarios" },
  { key: "task_graph", label: "Task dependencies are acyclic and complete" },
  { key: "requirements_traceability", label: "Every requirement is covered by a task" },
] as const;
export type CheckKey = (typeof CHECKS)[number]["key"];
export type CheckStatus = "pass" | "fail" | "warn" | "skipped";
export interface CheckResult { key: CheckKey; label: string; status: CheckStatus; findings: string[] }

const res = (key: CheckKey, status: CheckStatus, findings: string[] = []): CheckResult => ({ key, label: CHECKS.find((c) => c.key === key)!.label, status, findings });

export function checkOpenApi(text: string | undefined): CheckResult {
  if (text == null) return res("openapi_valid", "skipped", ["No api/openapi.json artifact"]);
  let doc: Record<string, unknown>;
  try { doc = JSON.parse(text); } catch (e) { return res("openapi_valid", "fail", [`Invalid JSON: ${(e as Error).message}`]); }
  const f: string[] = [];
  if (typeof doc.openapi !== "string" || !/^3\.[01]\.\d+$/.test(doc.openapi)) f.push("`openapi` must be 3.0.x or 3.1.x");
  const info = doc.info as Record<string, unknown> | undefined;
  if (!info || typeof info.title !== "string" || typeof info.version !== "string") f.push("`info.title` and `info.version` are required");
  const paths = (doc.paths ?? {}) as Record<string, Record<string, unknown>>;
  if (!Object.keys(paths).length) f.push("No paths");
  const schemas = ((doc.components as Record<string, unknown> | undefined)?.schemas ?? {}) as Record<string, unknown>;
  const opIds = new Set<string>();
  for (const [p, item] of Object.entries(paths)) {
    if (!p.startsWith("/")) f.push(`Path ${p} must start with /`);
    const params = [...p.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
    const declared = new Set(((item.parameters as { name: string; in: string }[] | undefined) ?? []).filter((x) => x.in === "path").map((x) => x.name));
    for (const [method, op] of Object.entries(item)) {
      if (!["get", "post", "put", "patch", "delete", "head", "options"].includes(method)) continue;
      const o = op as Record<string, unknown>;
      if (!o.responses || !Object.keys(o.responses as object).length) f.push(`${method.toUpperCase()} ${p} has no responses`);
      if (typeof o.operationId === "string") { if (opIds.has(o.operationId)) f.push(`Duplicate operationId ${o.operationId}`); opIds.add(o.operationId); }
      const opDeclared = new Set([...declared, ...(((o.parameters as { name: string; in: string }[] | undefined) ?? []).filter((x) => x.in === "path").map((x) => x.name))]);
      for (const name of params) if (!opDeclared.has(name)) f.push(`${method.toUpperCase()} ${p}: path parameter {${name}} is not declared`);
    }
  }
  for (const m of text.matchAll(/"\$ref":\s*"#\/components\/schemas\/([^"]+)"/g)) if (!(m[1] in schemas)) f.push(`Unresolved $ref to ${m[1]}`);
  return res("openapi_valid", f.length ? "fail" : "pass", [...new Set(f)]);
}

const stripSqlComments = (sql: string) => sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

export function checkSqlRls(sql: string | undefined): CheckResult {
  if (sql == null) return res("sql_rls", "skipped", ["No migration artifact"]);
  const s = stripSqlComments(sql).toLowerCase();
  const tables = [...s.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z_][a-z0-9_.]*)/g)].map((m) => m[1]);
  if (!tables.length) return res("sql_rls", "warn", ["No tables created"]);
  const f: string[] = [];
  for (const t of tables) {
    const esc = t.replace(/\./g, "\\.");
    if (!new RegExp(`alter\\s+table\\s+${esc}\\s+enable\\s+row\\s+level\\s+security`).test(s)) f.push(`${t}: row-level security is not enabled`);
    if (!new RegExp(`create\\s+policy\\s+\\w+\\s+on\\s+${esc}\\b`).test(s)) f.push(`${t}: no policy`);
  }
  return res("sql_rls", f.length ? "fail" : "pass", f);
}

export function checkSqlSafety(sql: string | undefined): CheckResult {
  if (sql == null) return res("sql_safety", "skipped", ["No migration artifact"]);
  const s = stripSqlComments(sql).toLowerCase();
  const rules: [RegExp, string][] = [
    [/\bdrop\s+(table|schema|database|policy|function|role)\b/, "DROP statement"],
    [/\btruncate\b/, "TRUNCATE statement"],
    [/\bdelete\s+from\b/, "DELETE statement in a schema migration"],
    [/\bdisable\s+row\s+level\s+security\b/, "Disables row-level security"],
    [/\bgrant\s+[^;]*\bto\s+(anon|public)\b/, "GRANT to anon/public"],
    [/\bsecurity\s+definer\b(?![^;]*set\s+search_path)/, "SECURITY DEFINER without a fixed search_path"],
    [/\busing\s*\(\s*true\s*\)/, "Policy that allows every row (using (true))"],
    [/\bcreate\s+(?:or\s+replace\s+)?function\b[^;]*\blanguage\s+(plpythonu|plperlu|c)\b/, "Untrusted procedural language"],
  ];
  const f = rules.filter(([re]) => re.test(s)).map(([, m]) => m);
  return res("sql_safety", f.length ? "fail" : "pass", f);
}

export function checkGherkin(files: readonly { path: string; content: string }[]): CheckResult {
  if (!files.length) return res("gherkin_structure", "skipped", ["No feature files"]);
  const f: string[] = [];
  for (const file of files) {
    const lines = file.content.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
    if (!lines.some((l) => l.startsWith("Feature:"))) f.push(`${file.path}: no Feature`);
    const scenarios: string[][] = [];
    for (const l of lines) {
      if (/^Scenario( Outline)?:/.test(l)) scenarios.push([]);
      else if (scenarios.length && /^(Given|When|Then|And|But)\b/.test(l)) scenarios[scenarios.length - 1].push(l.split(/\s/)[0]);
    }
    if (!scenarios.length) f.push(`${file.path}: no Scenario`);
    scenarios.forEach((steps, i) => {
      for (const kw of ["Given", "When", "Then"]) if (!steps.includes(kw)) f.push(`${file.path}: scenario ${i + 1} has no ${kw} step`);
      if (steps.indexOf("Then") >= 0 && steps.indexOf("When") > steps.indexOf("Then")) f.push(`${file.path}: scenario ${i + 1} has When after Then`);
    });
  }
  return res("gherkin_structure", f.length ? "fail" : "pass", f);
}

export interface BuildReport {
  checks: CheckResult[];
  summary: Record<CheckStatus, number>;
  status: "passed" | "failed" | "passed_with_warnings";
  artifacts: { path: string; kind: string; bytes: number; sha256: string; scan: "clean" | "blocked" }[];
  plan: ImplementationPlan;
  codeGeneration: typeof CODE_GENERATION_ENVIRONMENT;
  disclaimer: string;
}

export function runStaticChecks(m: Pick<MvpInput, "requirements" | "stories" | "tasks">, artifacts: readonly CheckedArtifact[]): BuildReport {
  const byPath = new Map(artifacts.map((a) => [a.path, a]));
  const checks: CheckResult[] = [];
  const pathIssues = artifacts.filter((a) => a.pathError).map((a) => `${a.path}: ${a.pathError}`);
  checks.push(res("artifact_paths", pathIssues.length ? "fail" : "pass", pathIssues));
  const secretIssues = artifacts.flatMap((a) => scanForSecrets(a.content).map((x) => `${a.path}:${x.line} ${x.rule} (${x.preview})`));
  checks.push(res("secrets_scan", secretIssues.length ? "fail" : "pass", secretIssues));
  checks.push(checkOpenApi(byPath.get("api/openapi.json")?.content));
  const sql = artifacts.filter((a) => a.kind === "migration").map((a) => a.content).join("\n") || undefined;
  checks.push(checkSqlRls(sql));
  checks.push(checkSqlSafety(sql));
  const features = artifacts.filter((a) => a.path.endsWith(".feature"));
  checks.push(checkGherkin(features));

  // Story coverage: every requirement → a story → a feature file with scenarios tagged with it.
  const cov: string[] = [];
  for (const r of m.requirements) {
    const stories = m.stories.filter((s) => s.requirementId === r.id);
    if (!stories.length) cov.push(`${r.id} has no user story`);
    else if (!features.some((f) => new RegExp(`@${r.id}\\b`).test(f.content) && /Scenario:/.test(f.content))) cov.push(`${r.id} has no tagged scenario`);
  }
  checks.push(res("story_coverage", !m.requirements.length ? "warn" : cov.length ? "fail" : "pass", m.requirements.length ? cov : ["No requirements to cover"]));

  const plan = implementationPlan(m.tasks);
  checks.push(res("task_graph", plan.ok ? "pass" : "fail", plan.problems));

  const covered = new Set(m.tasks.flatMap((t) => t.requirementIds));
  const untraced = m.requirements.filter((r) => !covered.has(r.id)).map((r) => `${r.id} is not covered by any task`);
  const unknown = [...covered].filter((id) => !m.requirements.some((r) => r.id === id)).map((id) => `A task references unknown requirement ${id}`);
  checks.push(res("requirements_traceability", !m.requirements.length ? "warn" : untraced.length || unknown.length ? "fail" : "pass", m.requirements.length ? [...untraced, ...unknown] : ["No requirements to trace"]));

  const summary = { pass: 0, fail: 0, warn: 0, skipped: 0 } as Record<CheckStatus, number>;
  for (const c of checks) summary[c.status]++;
  return {
    checks,
    summary,
    status: summary.fail ? "failed" : summary.warn || summary.skipped ? "passed_with_warnings" : "passed",
    artifacts: artifacts.map((a) => ({ path: a.path, kind: a.kind, bytes: a.bytes, sha256: a.sha256, scan: a.scan.status })),
    plan,
    codeGeneration: CODE_GENERATION_ENVIRONMENT,
    disclaimer: BUILD_DISCLAIMER,
  };
}

/** Generates and checks a full MVP package. */
export function buildMvpPackage(m: MvpInput): { artifacts: CheckedArtifact[]; report: BuildReport } {
  const artifacts = generateArtifacts(m).map(checkArtifact);
  return { artifacts, report: runStaticChecks(m, artifacts) };
}

// ---------------------------------------------------------------------------
// Deployment readiness (never executes a deployment)
// ---------------------------------------------------------------------------
export type ReadinessStatus = "met" | "not_met" | "unverified";
export interface ReadinessItem { key: string; label: string; status: ReadinessStatus; note: string }

export interface DeploymentReadinessInput {
  report: BuildReport | null;
  externalTests: { status: "passed" | "failed"; recordedAt: string } | null;
  tasks: { total: number; done: number; blocked: number };
  deploymentApproved: boolean;
}

export function deploymentReadiness(i: DeploymentReadinessInput): { items: ReadinessItem[]; ready: boolean; note: string } {
  const r = i.report;
  const chk = (k: CheckKey) => r?.checks.find((c) => c.key === k)?.status;
  const items: ReadinessItem[] = [
    { key: "static_checks", label: "Static checks pass", status: !r ? "not_met" : r.summary.fail ? "not_met" : "met", note: r ? `${r.summary.pass} passed, ${r.summary.fail} failed, ${r.summary.warn + r.summary.skipped} warnings/skipped` : "No check run yet" },
    { key: "no_secrets", label: "No secrets in artifacts", status: chk("secrets_scan") === "pass" ? "met" : r ? "not_met" : "unverified", note: "Credentials come from the environment only" },
    { key: "migrations_safe", label: "Migration has RLS and no destructive statements", status: chk("sql_rls") === "pass" && chk("sql_safety") === "pass" ? "met" : r ? "not_met" : "unverified", note: "Checked statically; review by a person still required" },
    { key: "tasks_done", label: "All implementation tasks done", status: i.tasks.total && i.tasks.done === i.tasks.total ? "met" : "not_met", note: `${i.tasks.done}/${i.tasks.total} done${i.tasks.blocked ? `, ${i.tasks.blocked} blocked` : ""}` },
    { key: "code_compiled_and_tested", label: "Product code compiled and tests run", status: i.externalTests?.status === "passed" ? "met" : i.externalTests?.status === "failed" ? "not_met" : "unverified", note: i.externalTests ? `External test run recorded as ${i.externalTests.status} by a person` : "VentureOS does not compile or run product code; record an external CI result" },
    { key: "deployment_approval", label: "Deployment approved by a person", status: i.deploymentApproved ? "met" : "not_met", note: "A product_launch approval is required. VentureOS never deploys." },
  ];
  return { items, ready: items.every((x) => x.status === "met"), note: "Readiness only. VentureOS does not deploy applications or change external production systems." };
}
