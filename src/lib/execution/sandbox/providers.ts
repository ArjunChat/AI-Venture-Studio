/**
 * Sandbox providers. Only the background worker calls run(); the web
 * application never executes generated code.
 *
 *  - namespace: REAL isolation with Linux namespaces (util-linux unshare,
 *    setpriv, prlimit). New network namespace (loopback only), mount namespace
 *    (home, /root, /tmp, /var/tmp, /run, /srv, the app directory and the
 *    sandbox root are hidden behind empty tmpfs), PID namespace with a private
 *    /proc, a per-run unprivileged uid with no capabilities and no_new_privs,
 *    rlimits on memory, CPU, processes and file size, a wall-clock timeout and
 *    an environment built from scratch. Needs Linux and root (CAP_SYS_ADMIN).
 *  - docker: `docker run --network none --read-only --cap-drop ALL ...`.
 *    Implemented but only used when a Docker daemon answers and the
 *    self-test passes.
 *  - simulated: executes NOTHING. For automated tests of the orchestration
 *    only; its results are recorded with executed=false and never count as a
 *    real test run. Refused outside NODE_ENV=test.
 */
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import {
  parseTap, sandboxEnv, sanitizeOutput, validateCommand,
  type CommandResult, type SandboxCommand, type SandboxLimits, type SandboxProviderName,
} from "../sandbox-policy";
import { createWorkspace, destroyWorkspace, sandboxRoot, type Workspace } from "./workspace";

export interface ProviderAvailability { provider: SandboxProviderName | null; available: boolean; verified: boolean; executes: boolean; reason: string; checks: string[] }

export interface SandboxProvider {
  readonly name: SandboxProviderName;
  /** True only for providers that really execute code. */
  readonly executes: boolean;
  detect(): Promise<ProviderAvailability>;
  run(ws: Workspace, cmd: SandboxCommand, limits: SandboxLimits, signal?: AbortSignal): Promise<CommandResult>;
}

const which = (bin: string): string | null => {
  for (const dir of ["/usr/bin", "/bin", "/usr/sbin", "/sbin", "/usr/local/bin"]) {
    const p = path.join(dir, bin);
    if (existsSync(p)) return p;
  }
  return null;
};

/** Node binary used inside the sandbox (absolute path; never resolved via PATH at run time). */
export function sandboxNodeBinary(): string {
  const p = process.env.SANDBOX_NODE_BIN?.trim() || process.execPath;
  if (!path.isAbsolute(p) || !existsSync(p)) throw new Error("Sandbox node binary not found");
  return p;
}

/** Collects output while keeping memory bounded (tail is kept). */
class Tail {
  private chunks: Buffer[] = [];
  private size = 0;
  dropped = 0;
  constructor(private readonly cap: number) {}
  push(b: Buffer) {
    this.chunks.push(b);
    this.size += b.length;
    while (this.size > this.cap && this.chunks.length > 1) {
      const c = this.chunks.shift()!;
      this.size -= c.length;
      this.dropped += c.length;
    }
  }
  text() { return Buffer.concat(this.chunks).toString("utf8"); }
}

function finish(cmd: SandboxCommand, limits: SandboxLimits, r: { exitCode: number | null; signal: string | null; timedOut: boolean; durationMs: number; out: Tail; err: Tail; error?: string }): CommandResult {
  const so = sanitizeOutput(r.out.text(), limits.maxOutputBytes);
  const se = sanitizeOutput(r.error ? `${r.error}\n${r.err.text()}` : r.err.text(), limits.maxOutputBytes);
  const tests = cmd.preset === "unit_tests" ? parseTap(so.text) : undefined;
  const status = r.error ? "error" : r.timedOut ? "timed_out" : r.exitCode === 0 ? "passed" : "failed";
  return {
    label: cmd.label, preset: cmd.preset, argv: cmd.argv, status, exitCode: r.exitCode, signal: r.signal, durationMs: r.durationMs,
    stdout: so.text, stderr: se.text, truncatedBytes: so.truncatedBytes + se.truncatedBytes + r.out.dropped + r.err.dropped, redactions: so.redactions + se.redactions, tests,
  };
}

function refused(cmd: SandboxCommand, reason: string): CommandResult {
  return { label: cmd.label, preset: cmd.preset, argv: cmd.argv, status: "refused", exitCode: null, signal: null, durationMs: 0, stdout: "", stderr: reason, truncatedBytes: 0, redactions: 0 };
}

/** Spawns argv in its own process group and kills the whole group at the deadline. */
function runProcess(argv: string[], env: Record<string, string>, cwd: string, cmd: SandboxCommand, limits: SandboxLimits, signal?: AbortSignal): Promise<CommandResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    const out = new Tail(limits.maxOutputBytes * 2);
    const err = new Tail(limits.maxOutputBytes * 2);
    let timedOut = false;
    let settled = false;
    const child = spawn(argv[0], argv.slice(1), { cwd, env: env as NodeJS.ProcessEnv, stdio: ["ignore", "pipe", "pipe"], detached: true });
    const kill = () => { try { process.kill(-child.pid!, "SIGKILL"); } catch { /* already gone */ } };
    const timer = setTimeout(() => { timedOut = true; kill(); }, limits.timeoutMs);
    let aborted = false;
    const onAbort = () => { aborted = true; kill(); };
    if (signal?.aborted) onAbort(); else signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout!.on("data", (b: Buffer) => out.push(b));
    child.stderr!.on("data", (b: Buffer) => err.push(b));
    const done = (exitCode: number | null, sig: string | null, error?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      kill();
      resolve(finish(cmd, limits, { exitCode, signal: sig, timedOut, durationMs: Date.now() - started, out, err, error: error ?? (aborted ? "Cancelled" : undefined) }));
    };
    child.on("error", (e) => done(null, null, `Could not start the sandbox: ${e.message}`));
    child.on("close", (code, signal) => done(code, signal));
  });
}

// ---------------------------------------------------------------------------
// namespace provider (real)
// ---------------------------------------------------------------------------
const NAMESPACE_SCRIPT = `
set -eu
ws="$1"; uid="$2"; as="$3"; cpu="$4"; nproc="$5"; fsize="$6"; nodebin="$7"; hide="$8"; shift 8
mount --make-rprivate /
mount -t tmpfs -o size=16m,mode=755 sandbox /mnt
mkdir /mnt/work
mount --bind "$ws" /mnt/work
for d in /home /root /tmp /var/tmp /run /srv /media $hide; do
  if [ -d "$d" ]; then mount -t tmpfs -o size=1m,mode=755 sandbox "$d"; fi
done
cd /mnt/work
exec setpriv --reuid="$uid" --regid="$uid" --clear-groups --no-new-privs --inh-caps=-all --bounding-set=-all -- \\
  prlimit --as="$as" --cpu="$cpu" --nproc="$nproc" --fsize="$fsize" --core=0 -- "$nodebin" "$@"
`;

export class NamespaceProvider implements SandboxProvider {
  readonly name = "namespace" as const;
  readonly executes = true;
  private cached: ProviderAvailability | null = null;

  /** Directories hidden inside the sandbox in addition to the defaults. */
  hiddenDirs(): string[] {
    const dirs = new Set<string>([process.cwd(), sandboxRoot()]);
    for (const d of (process.env.SANDBOX_HIDE_DIRS ?? "").split(":")) if (d && path.isAbsolute(d)) dirs.add(path.resolve(d));
    return [...dirs].filter((d) => d !== "/" && !/\s/.test(d));
  }

  argv(ws: Workspace, cmd: SandboxCommand, limits: SandboxLimits): string[] {
    const unshare = which("unshare");
    if (!unshare) throw new Error("unshare not found");
    return [
      unshare, "--net", "--mount", "--pid", "--fork", "--mount-proc", "--", "/bin/sh", "-c", NAMESPACE_SCRIPT, "sandbox",
      ws.dir, String(ws.uid), String(limits.memoryMb * 1024 * 1024), String(limits.cpuSeconds), String(limits.maxProcesses),
      String(limits.maxFileBytes), sandboxNodeBinary(), this.hiddenDirs().join(" "), ...cmd.argv.slice(1),
    ];
  }

  async detect(): Promise<ProviderAvailability> {
    if (this.cached) return this.cached;
    const checks: string[] = [];
    const no = (reason: string) => (this.cached = { provider: "namespace", available: false, verified: false, executes: true, reason, checks });
    if (process.platform !== "linux") return no("Linux namespaces need Linux");
    if (process.getuid?.() !== 0) return no("The worker must run as root (CAP_SYS_ADMIN) to create namespaces");
    for (const bin of ["unshare", "setpriv", "prlimit", "mount"]) if (!which(bin)) return no(`${bin} (util-linux) is not installed`);
    try { sandboxNodeBinary(); } catch (e) { return no((e as Error).message); }
    checks.push("linux", "root", "util-linux");
    // Self-test: run a probe inside the sandbox and confirm every boundary.
    const probe = await this.selfTest();
    checks.push(...probe.checks);
    if (!probe.ok) return no(`Sandbox self-test failed: ${probe.reason}`);
    this.cached = { provider: "namespace", available: true, verified: true, executes: true, reason: "Linux namespace sandbox verified by self-test", checks };
    return this.cached;
  }

  private async selfTest(): Promise<{ ok: boolean; reason: string; checks: string[] }> {
    const hidden = this.hiddenDirs();
    const probe = `import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import net from "node:net";
test("unprivileged", () => { assert.notEqual(process.getuid(), 0); });
test("clean environment", () => { assert.deepEqual(Object.keys(process.env).filter((k) => /SECRET|TOKEN|KEY|PASSWORD|DATABASE|SUPABASE/i.test(k)), []); });
test("host directories hidden", () => { for (const d of ${JSON.stringify(hidden)}) assert.ok(!existsSync(d) || readdirSync(d).length === 0, d); assert.equal(readdirSync("/root").length, 0); });
test("private process table", () => { assert.ok(readdirSync("/proc").filter((x) => /^\\d+$/.test(x)).length < 20); });
test("no network", async () => {
  await assert.rejects(new Promise((res, rej) => { const s = net.connect({ host: "1.1.1.1", port: 443, timeout: 2000 }, () => { s.destroy(); res(); }); s.on("error", rej); s.on("timeout", () => { s.destroy(); rej(new Error("timeout")); }); }));
});
`;
    const id = randomUUID();
    let ws: Workspace | null = null;
    try {
      ws = createWorkspace(id, [{ path: "test/probe.test.js", content: probe }]);
      const r = await this.run(ws, { preset: "unit_tests", argv: ["node", "--test", "--test-reporter=tap", "test/probe.test.js"], label: "Sandbox self-test" }, { timeoutMs: 20_000, memoryMb: 1024, cpuSeconds: 20, maxProcesses: 64, maxFileBytes: 1024 * 1024, maxOutputBytes: 32 * 1024, network: "none" });
      const t = r.tests;
      const ok = r.status === "passed" && !!t && t.parsed && t.tests === 5 && t.passed === 5;
      return { ok, reason: ok ? "" : `${r.status}${t?.failures.length ? `: ${t.failures.join(", ")}` : ""} ${r.stderr.slice(0, 300)}`.trim(), checks: ok ? ["uid", "env", "filesystem", "pid", "network"] : [] };
    } catch (e) {
      return { ok: false, reason: (e as Error).message, checks: [] };
    } finally {
      if (ws) destroyWorkspace(ws);
    }
  }

  async run(ws: Workspace, cmd: SandboxCommand, limits: SandboxLimits, signal?: AbortSignal): Promise<CommandResult> {
    const bad = validateCommand(cmd.argv);
    if (bad) return refused(cmd, bad);
    const env = sandboxEnv({ PATH: `${path.dirname(sandboxNodeBinary())}:/usr/bin:/bin`, TMPDIR: "/mnt/work/.tmp" }, "/mnt/work");
    return runProcess(this.argv(ws, cmd, limits), env, "/", cmd, limits, signal);
  }
}

// ---------------------------------------------------------------------------
// docker provider (implemented; needs a reachable daemon)
// ---------------------------------------------------------------------------
export class DockerProvider implements SandboxProvider {
  readonly name = "docker" as const;
  readonly executes = true;
  private cached: ProviderAvailability | null = null;
  readonly image = process.env.SANDBOX_DOCKER_IMAGE?.trim() || "node:22-alpine";

  argv(ws: Workspace, cmd: SandboxCommand, limits: SandboxLimits): string[] {
    const env = sandboxEnv({ PATH: "/usr/local/bin:/usr/bin:/bin", TMPDIR: "/work/.tmp" }, "/work");
    return [
      "docker", "run", "--rm", "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
      "--user", `${ws.uid}:${ws.uid}`, "--memory", `${limits.memoryMb}m`, "--memory-swap", `${limits.memoryMb}m`, "--cpus", "1",
      "--pids-limit", String(limits.maxProcesses), "--ulimit", `fsize=${limits.maxFileBytes}`, "--ulimit", `cpu=${limits.cpuSeconds}`,
      "--tmpfs", "/tmp:size=16m", "-v", `${ws.dir}:/work:rw`, "-w", "/work",
      ...Object.entries(env).flatMap(([k, v]) => ["-e", `${k}=${v}`]),
      this.image, ...cmd.argv,
    ];
  }

  async detect(): Promise<ProviderAvailability> {
    if (this.cached) return this.cached;
    const docker = which("docker");
    if (!docker) return (this.cached = { provider: "docker", available: false, verified: false, executes: true, reason: "Docker CLI is not installed", checks: [] });
    const v = spawnSync(docker, ["version", "--format", "{{.Server.Version}}"], { timeout: 5000, encoding: "utf8", env: { PATH: "/usr/bin:/bin" } as unknown as NodeJS.ProcessEnv });
    if (v.status !== 0) return (this.cached = { provider: "docker", available: false, verified: false, executes: true, reason: "Docker daemon is not reachable", checks: ["cli"] });
    // A daemon answers, but this provider has not been verified by a self-test in this build.
    return (this.cached = { provider: "docker", available: false, verified: false, executes: true, reason: "Docker daemon found, but the Docker provider has not been verified; set SANDBOX_PROVIDER=docker and SANDBOX_DOCKER_VERIFIED=1 after reviewing it", checks: ["cli", "daemon"] });
  }

  async run(ws: Workspace, cmd: SandboxCommand, limits: SandboxLimits, signal?: AbortSignal): Promise<CommandResult> {
    const bad = validateCommand(cmd.argv);
    if (bad) return refused(cmd, bad);
    return runProcess(this.argv(ws, cmd, limits), { PATH: "/usr/bin:/bin" }, "/", cmd, limits, signal);
  }
}

// ---------------------------------------------------------------------------
// simulated provider (tests only; executes nothing)
// ---------------------------------------------------------------------------
export type SimulatedOutcome = "pass" | "fail" | "timeout" | "throw";
export class SimulatedProvider implements SandboxProvider {
  readonly name = "simulated" as const;
  readonly executes = false;
  constructor(public outcome: SimulatedOutcome = "pass", public delayMs = 0) {}
  async detect(): Promise<ProviderAvailability> {
    const ok = process.env.NODE_ENV === "test";
    return { provider: "simulated", available: ok, verified: false, executes: false, reason: ok ? "SIMULATED: nothing is executed (test environment only)" : "The simulated provider is only allowed in tests", checks: [] };
  }
  async run(_ws: Workspace, cmd: SandboxCommand, limits: SandboxLimits, signal?: AbortSignal): Promise<CommandResult> {
    const bad = validateCommand(cmd.argv);
    if (bad) return refused(cmd, bad);
    if (this.delayMs) {
      await new Promise<void>((res) => {
        const t = setTimeout(res, this.delayMs);
        signal?.addEventListener("abort", () => { clearTimeout(t); res(); }, { once: true });
      });
    }
    if (signal?.aborted) return { ...refused(cmd, "Cancelled"), status: "error" };
    if (this.outcome === "throw") throw new Error("simulated provider crash");
    const files = cmd.argv.filter((a) => a.startsWith("test/")).length;
    const tap = cmd.preset === "unit_tests" ? `# SIMULATED — not executed\n# tests ${files}\n# pass ${this.outcome === "pass" ? files : 0}\n# fail ${this.outcome === "pass" ? 0 : files}\n# skipped 0\n# todo 0\n` : "";
    const res = { exitCode: this.outcome === "pass" ? 0 : this.outcome === "timeout" ? null : 1, signal: this.outcome === "timeout" ? "SIGKILL" : null, timedOut: this.outcome === "timeout", durationMs: 0 };
    const out = new Tail(limits.maxOutputBytes); out.push(Buffer.from(tap));
    return finish(cmd, limits, { ...res, out, err: new Tail(1024) });
  }
}

// ---------------------------------------------------------------------------
// selection
// ---------------------------------------------------------------------------
let override: SandboxProvider | null = null;
/** Tests only: force a provider (e.g. SimulatedProvider). */
export function setSandboxProviderForTests(p: SandboxProvider | null) {
  if (process.env.NODE_ENV !== "test") throw new Error("Provider overrides are only allowed in tests");
  override = p;
}

const namespaceProvider = new NamespaceProvider();
const dockerProvider = new DockerProvider();

/**
 * Picks the provider named by SANDBOX_PROVIDER (auto | namespace | docker | none).
 * "auto" uses the namespace provider when its self-test passes. With nothing
 * usable the result says why, and build runs are refused — never faked.
 */
export async function selectSandboxProvider(): Promise<{ provider: SandboxProvider | null; availability: ProviderAvailability }> {
  if (override) return { provider: override, availability: await override.detect() };
  const want = (process.env.SANDBOX_PROVIDER ?? "auto").trim().toLowerCase();
  const none = (reason: string): ProviderAvailability => ({ provider: null, available: false, verified: false, executes: false, reason, checks: [] });
  if (want === "none") return { provider: null, availability: none("Sandbox execution is disabled (SANDBOX_PROVIDER=none)") };
  if (want === "simulated") return { provider: null, availability: none("The simulated provider cannot be selected by configuration") };
  if (want === "docker") {
    const a = await dockerProvider.detect();
    if (!a.available && process.env.SANDBOX_DOCKER_VERIFIED === "1" && a.checks.includes("daemon")) {
      return { provider: dockerProvider, availability: { ...a, available: true, reason: "Docker provider enabled by the operator (SANDBOX_DOCKER_VERIFIED=1)" } };
    }
    return { provider: a.available ? dockerProvider : null, availability: a };
  }
  const ns = await namespaceProvider.detect();
  if (ns.available || want === "namespace") return { provider: ns.available ? namespaceProvider : null, availability: ns };
  const d = await dockerProvider.detect();
  return { provider: null, availability: none(`No verified sandbox: ${ns.reason}; ${d.reason}`) };
}
