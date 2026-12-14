/**
 * Sandbox execution policy (pure, deterministic).
 *
 * Generated project code is executed only by a sandbox provider running in
 * the background worker, never in the web application. This module decides
 * WHAT may run: a small allow-list of argv-only commands (no shell, no eval,
 * no package installs), bounded resource limits, an empty environment and
 * workspace-relative file paths. Providers enforce HOW (namespaces, uid,
 * rlimits, timeouts). Everything here is unit-tested without executing code.
 */
import { redactSecrets, scanForSecrets } from "@/lib/venture/artifacts";

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------
export interface SandboxLimits {
  /** Wall-clock limit per command; the process group is killed at the limit. */
  timeoutMs: number;
  /** Address-space limit (RLIMIT_AS). */
  memoryMb: number;
  /** CPU-time limit (RLIMIT_CPU). */
  cpuSeconds: number;
  /** Process/thread limit (RLIMIT_NPROC) for the sandbox uid. */
  maxProcesses: number;
  /** Largest file the command may write (RLIMIT_FSIZE). */
  maxFileBytes: number;
  /** stdout/stderr kept per command; the rest is dropped and counted. */
  maxOutputBytes: number;
  /** Network access. Only "none" is supported. */
  network: "none";
}

export const DEFAULT_LIMITS: SandboxLimits = {
  timeoutMs: 60_000, memoryMb: 2048, cpuSeconds: 60, maxProcesses: 64, maxFileBytes: 10 * 1024 * 1024, maxOutputBytes: 64 * 1024, network: "none",
};
export const MAX_LIMITS: SandboxLimits = {
  timeoutMs: 300_000, memoryMb: 4096, cpuSeconds: 300, maxProcesses: 256, maxFileBytes: 50 * 1024 * 1024, maxOutputBytes: 256 * 1024, network: "none",
};
const MIN_LIMITS: Omit<SandboxLimits, "network"> = { timeoutMs: 1_000, memoryMb: 256, cpuSeconds: 1, maxProcesses: 8, maxFileBytes: 1024, maxOutputBytes: 1024 };

/** Clamps requested limits into the allowed range. Network can never be enabled. */
export function resolveLimits(req: Partial<Record<keyof SandboxLimits, unknown>> = {}): SandboxLimits {
  const out = { ...DEFAULT_LIMITS };
  for (const k of Object.keys(MIN_LIMITS) as (keyof typeof MIN_LIMITS)[]) {
    const v = req[k];
    if (typeof v === "number" && Number.isFinite(v)) out[k] = Math.round(Math.min(MAX_LIMITS[k], Math.max(MIN_LIMITS[k], v)));
  }
  out.network = "none";
  return out;
}

// ---------------------------------------------------------------------------
// Workspace paths
// ---------------------------------------------------------------------------
const SOURCE_FILE = /^(src|test)\/[A-Za-z0-9_-]+(\.test)?\.js$/;

/** A file the allow-listed commands may name: src/*.js or test/*.js only. */
export function isRunnableSource(path: string): boolean {
  return SOURCE_FILE.test(path);
}

// ---------------------------------------------------------------------------
// Command allow-list (argv only; a shell is never used)
// ---------------------------------------------------------------------------
export type CommandPreset = "syntax_check" | "unit_tests";
export interface SandboxCommand { preset: CommandPreset; argv: string[]; label: string }

const NODE_FLAGS = new Set(["--check", "--test", "--test-reporter=tap"]);
const HEAP_FLAG = /^--max-old-space-size=\d{2,5}$/;

/**
 * Validates an argv against the allow-list. Only `node` may run; only the
 * listed flags are allowed (no -e/--eval, -r/--require, --import, inspector,
 * experimental or permission flags); every other argument must be a runnable
 * workspace file. Returns the reason for refusal, or null.
 */
export function validateCommand(argv: readonly string[]): string | null {
  if (!Array.isArray(argv) || argv.length < 2) return "A command needs a program and at least one argument";
  if (argv.length > 120) return "Too many arguments";
  if (argv[0] !== "node") return `Program '${String(argv[0]).slice(0, 40)}' is not on the allow-list (only node)`;
  let mode: "check" | "test" | null = null;
  let files = 0;
  for (const a of argv.slice(1)) {
    if (typeof a !== "string" || a.length > 200) return "Invalid argument";
    if (a.startsWith("-")) {
      if (HEAP_FLAG.test(a)) continue;
      if (!NODE_FLAGS.has(a)) return `Flag '${a.slice(0, 40)}' is not allowed`;
      if (a === "--check") { if (mode === "test") return "--check and --test cannot be combined"; mode = "check"; }
      if (a === "--test") { if (mode === "check") return "--check and --test cannot be combined"; mode = "test"; }
      if (a === "--test-reporter=tap" && mode !== "test") return "--test-reporter needs --test first";
      continue;
    }
    if (!isRunnableSource(a)) return `Argument '${a.slice(0, 60)}' is not a workspace source file (src/*.js or test/*.js)`;
    if (mode === "test" && !a.startsWith("test/")) return "Only test/ files can be passed to --test";
    files++;
  }
  if (!mode) return "Only syntax checks (--check) and the test runner (--test) are allowed";
  if (mode === "check" && files !== 1) return "--check takes exactly one file";
  if (mode === "test" && files < 1) return "--test needs at least one test file";
  return null;
}

/** The commands for a build run, derived from the files in the workspace. */
export function planCommands(paths: readonly string[], limits: SandboxLimits = DEFAULT_LIMITS): SandboxCommand[] {
  const heap = `--max-old-space-size=${Math.max(64, Math.floor(limits.memoryMb / 2))}`;
  const src = paths.filter(isRunnableSource).sort();
  const tests = src.filter((p) => p.startsWith("test/") && p.endsWith(".test.js"));
  const cmds: SandboxCommand[] = src.map((p) => ({ preset: "syntax_check" as const, argv: ["node", heap, "--check", p], label: `Syntax check ${p}` }));
  if (tests.length) cmds.push({ preset: "unit_tests", argv: ["node", heap, "--test", "--test-reporter=tap", ...tests], label: `Run ${tests.length} test file(s)` });
  return cmds;
}

// ---------------------------------------------------------------------------
// Environment: never inherited from the worker
// ---------------------------------------------------------------------------
export const SANDBOX_ENV_ALLOWED = ["PATH", "HOME", "LANG", "TZ", "NODE_ENV", "CI", "NO_COLOR", "TMPDIR"] as const;
const SECRETISH_NAME = /(SECRET|TOKEN|PASSWORD|PASSWD|KEY|CREDENTIAL|DATABASE_URL|SUPABASE|PRIVATE|SESSION|COOKIE|AUTH)/i;

/**
 * Builds the sandbox environment from scratch. Only allow-listed names are
 * kept, and any name or value that looks like a credential is dropped even
 * if a caller tries to pass it.
 */
export function sandboxEnv(extra: Record<string, string> = {}, home = "/work"): Record<string, string> {
  const env: Record<string, string> = { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, LANG: "C.UTF-8", TZ: "UTC", NODE_ENV: "test", CI: "1", NO_COLOR: "1", TMPDIR: `${home}/.tmp` };
  for (const [k, v] of Object.entries(extra)) {
    if (!(SANDBOX_ENV_ALLOWED as readonly string[]).includes(k) || SECRETISH_NAME.test(k)) continue;
    if (typeof v !== "string" || v.length > 500 || scanForSecrets(v).length) continue;
    env[k] = v;
  }
  return env;
}

/** Names that must never reach a sandbox (used by tests and the provider self-check). */
export function leakedSecretNames(env: Record<string, string | undefined>): string[] {
  return Object.keys(env).filter((k) => SECRETISH_NAME.test(k));
}

// ---------------------------------------------------------------------------
// Output handling
// ---------------------------------------------------------------------------
/** Caps output and redacts anything secret-shaped before it is stored. */
export function sanitizeOutput(text: string, maxBytes: number): { text: string; truncatedBytes: number; redactions: number } {
  let t = text;
  let truncatedBytes = 0;
  const bytes = Buffer.byteLength(t, "utf8");
  if (bytes > maxBytes) {
    t = Buffer.from(t, "utf8").subarray(bytes - maxBytes).toString("utf8");
    truncatedBytes = bytes - maxBytes;
  }
  const r = redactSecrets(t);
  return { text: r.text, truncatedBytes, redactions: r.count };
}

// ---------------------------------------------------------------------------
// Test results (TAP from `node --test --test-reporter=tap`)
// ---------------------------------------------------------------------------
export interface TestSummary { tests: number; passed: number; failed: number; skipped: number; todo: number; failures: string[]; parsed: boolean }

export function parseTap(output: string): TestSummary {
  const num = (k: string) => {
    const m = output.match(new RegExp(`^# ${k} (\\d+)\\s*$`, "m"));
    return m ? Number(m[1]) : null;
  };
  const tests = num("tests");
  const failures = [...output.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1].trim()).filter((n) => !/^test\/.+\.js$/.test(n)).slice(0, 50);
  return {
    tests: tests ?? 0, passed: num("pass") ?? 0, failed: num("fail") ?? 0, skipped: num("skipped") ?? 0, todo: num("todo") ?? 0,
    failures, parsed: tests != null,
  };
}

// ---------------------------------------------------------------------------
// Run outcome
// ---------------------------------------------------------------------------
export type CommandStatus = "passed" | "failed" | "timed_out" | "error" | "refused";
export interface CommandResult {
  label: string; preset: CommandPreset; argv: string[]; status: CommandStatus; exitCode: number | null; signal: string | null;
  durationMs: number; stdout: string; stderr: string; truncatedBytes: number; redactions: number; tests?: TestSummary;
}
export type BuildRunStatus = "passed" | "failed" | "timed_out" | "error" | "refused";
/** Every status a build_runs row can hold (queued/running/cancelled are lifecycle states). */
export const BUILD_RUN_STATUSES = ["queued", "running", "passed", "failed", "timed_out", "error", "refused", "cancelled"] as const;
/** namespace and docker execute for real; simulated never does (tests only). */
export const SANDBOX_PROVIDERS = ["namespace", "docker", "simulated"] as const;
export type SandboxProviderName = (typeof SANDBOX_PROVIDERS)[number];

/** Overall status: the worst command decides; tests must have actually been parsed to count as passed. */
export function summarizeRun(results: readonly CommandResult[]): { status: BuildRunStatus; tests: TestSummary | null; reason: string } {
  if (!results.length) return { status: "refused", tests: null, reason: "Nothing to run: the workspace has no runnable source or test files" };
  const order: CommandStatus[] = ["refused", "error", "timed_out", "failed", "passed"];
  const worst = results.map((r) => r.status).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
  const t = results.find((r) => r.tests)?.tests ?? null;
  if (worst === "passed" && t && (!t.parsed || t.tests === 0)) return { status: "failed", tests: t, reason: "The test runner reported no tests" };
  const first = results.find((r) => r.status === worst)!;
  const reason = worst === "passed" ? `${results.length} command(s) passed${t ? `; ${t.passed}/${t.tests} tests passed` : ""}` : `${first.label}: ${worst.replace(/_/g, " ")}${first.exitCode != null ? ` (exit ${first.exitCode})` : ""}`;
  return { status: worst, tests: t, reason };
}
