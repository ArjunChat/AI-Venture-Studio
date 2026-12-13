/**
 * Loads .env.local (then .env) for the CLI scripts, the same files `next dev`
 * reads, so the database password never has to be typed on a command line
 * (where it would land in shell history). Variables already set in the shell
 * win. Values are never printed.
 *
 * Side-effect free: scripts import "./load-env", which calls this. Tests import
 * this file directly so they never pick up a developer's .env.local.
 *
 * Set VOS_SKIP_ENV_FILE=true to ignore the files (e.g. to target local PGlite
 * while .env.local points at Supabase).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";

export function loadEnvFiles(cwd = process.cwd()): string[] {
  if (process.env.VOS_SKIP_ENV_FILE === "true") return [];
  const loaded: string[] = [];
  for (const name of [".env.local", ".env"]) {
    const file = path.join(cwd, name);
    if (!existsSync(file)) continue;
    const parsed = parseEnv(readFileSync(file, "utf8")) as Record<string, string>;
    for (const [k, v] of Object.entries(parsed)) {
      if (process.env[k] === undefined || process.env[k] === "") process.env[k] = v;
    }
    loaded.push(name);
  }
  return loaded;
}

