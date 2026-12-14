/**
 * Per-run sandbox workspaces.
 *
 * Each build run gets a fresh directory under SANDBOX_ROOT/runs/<runId>,
 * owned by a per-run uid with mode 0700. Files are written only after their
 * path passes the artifact path rules AND resolves inside the workspace, so a
 * venture can never write (or read) outside its own run directory. The
 * workspace is deleted after the run; its content hash is recorded.
 */
import { createHash, randomInt } from "node:crypto";
import { chownSync, chmodSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, lstatSync } from "node:fs";
import path from "node:path";
import { validateArtifactPath } from "@/lib/venture/artifacts";

export const DEFAULT_SANDBOX_ROOT = "/var/tmp/ventureos-sandbox";
export const SANDBOX_UID_RANGE: [number, number] = [610_000, 619_999];

export function sandboxRoot(): string {
  const r = process.env.SANDBOX_ROOT?.trim() || DEFAULT_SANDBOX_ROOT;
  if (!path.isAbsolute(r) || r === "/" || r.split("/").length < 3) throw new Error("SANDBOX_ROOT must be an absolute directory at least two levels deep");
  return path.resolve(r);
}

export interface WorkspaceFile { path: string; content: string }
export interface Workspace { id: string; dir: string; uid: number; files: string[]; sha256: string; bytes: number }

const RUN_ID = /^[0-9a-f-]{36}$/;

/** Content hash over sorted (path, sha256(content)) pairs: stable and order-independent. */
export function workspaceHash(files: readonly WorkspaceFile[]): string {
  const h = createHash("sha256");
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    h.update(f.path).update("\0").update(createHash("sha256").update(f.content).digest("hex")).update("\n");
  }
  return h.digest("hex");
}

/** Resolves a workspace-relative path, refusing anything that would escape the workspace. */
export function containedPath(dir: string, rel: string): string {
  const err = validateArtifactPath(rel);
  if (err) throw new Error(`Refused path ${JSON.stringify(rel.slice(0, 80))}: ${err}`);
  const full = path.resolve(dir, rel);
  if (full !== dir && !full.startsWith(dir + path.sep)) throw new Error(`Refused path ${JSON.stringify(rel.slice(0, 80))}: escapes the workspace`);
  return full;
}

export function createWorkspace(runId: string, files: readonly WorkspaceFile[], opts: { root?: string; maxFiles?: number; maxBytes?: number } = {}): Workspace {
  if (!RUN_ID.test(runId)) throw new Error("Invalid run id");
  const root = opts.root ?? sandboxRoot();
  if (files.length > (opts.maxFiles ?? 200)) throw new Error("Too many files for one workspace");
  const bytes = files.reduce((n, f) => n + Buffer.byteLength(f.content, "utf8"), 0);
  if (bytes > (opts.maxBytes ?? 5 * 1024 * 1024)) throw new Error("Workspace content is too large");

  const runs = path.join(root, "runs");
  mkdirSync(runs, { recursive: true, mode: 0o700 });
  chmodSync(root, 0o700);
  chmodSync(runs, 0o700);
  const dir = path.join(runs, runId);
  if (existsSync(dir)) throw new Error("Workspace already exists");
  mkdirSync(dir, { mode: 0o700 });
  const isRoot = typeof process.getuid === "function" && process.getuid() === 0;
  const uid = isRoot ? randomInt(SANDBOX_UID_RANGE[0], SANDBOX_UID_RANGE[1] + 1) : (process.getuid?.() ?? 0);
  try {
    for (const f of files) {
      const full = containedPath(dir, f.path);
      // Create parents one level at a time, refusing symlinks on the way.
      const rel = path.relative(dir, path.dirname(full));
      let cur = dir;
      for (const part of rel ? rel.split(path.sep) : []) {
        cur = path.join(cur, part);
        if (existsSync(cur)) { if (!lstatSync(cur).isDirectory()) throw new Error(`Refused path ${f.path}: parent is not a directory`); }
        else mkdirSync(cur, { mode: 0o700 });
      }
      writeFileSync(full, f.content, { mode: 0o600, flag: "wx" });
    }
    mkdirSync(path.join(dir, ".tmp"), { mode: 0o700 });
    if (isRoot) chownTree(dir, uid);
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
  return { id: runId, dir, uid, files: files.map((f) => f.path).sort(), sha256: workspaceHash(files), bytes };
}

function chownTree(dir: string, uid: number) {
  chownSync(dir, uid, uid);
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) chownTree(p, uid);
    else if (e.isFile()) chownSync(p, uid, uid);
  }
}

/** Deletes a run workspace. Only ever removes a <root>/runs/<uuid> directory. */
export function destroyWorkspace(ws: Pick<Workspace, "dir">) {
  const dir = path.resolve(ws.dir);
  if (!RUN_ID.test(path.basename(dir)) || path.basename(path.dirname(dir)) !== "runs") throw new Error("Refusing to delete a directory that is not a run workspace");
  rmSync(dir, { recursive: true, force: true });
}
