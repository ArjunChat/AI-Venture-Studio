import "server-only";
import { z } from "zod";
import {
  isPrivilegedSupabaseKey,
  projectRefFromDatabaseUrl,
  projectRefFromSupabaseUrl,
  publicSupabaseKey,
} from "./supabase-keys";

/**
 * Server-side configuration. Read once per process, validated with zod.
 *
 * Modes are derived from which variables are present so that a fresh clone
 * runs with zero configuration (embedded PGlite + local auth), while a
 * Supabase deployment only needs its variables set.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url().optional(),
  PGLITE_DATA_DIR: z.string().default(".data/pglite"),
  DB_APPLY_LOCAL_SHIM: z.enum(["true", "false"]).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20).optional(),
  /** Current Supabase name for the browser-safe key; preferred over ANON_KEY. */
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20).optional(),
  SESSION_SECRET: z.string().min(32).optional(),
  OPENAI_API_KEY: z.string().min(10).optional(),
  ANTHROPIC_API_KEY: z.string().min(10).optional(),
  OPENAI_COMPATIBLE_BASE_URL: z.string().url().optional(),
  OPENAI_COMPATIBLE_API_KEY: z.string().min(1).optional(),
  LANGGRAPH_SERVICE_URL: z.string().url().optional(),
  N8N_WEBHOOK_BASE_URL: z.string().url().optional(),
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_HOST: z.string().url().optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).optional(),
  /** "true" closes self-service sign-up (existing members still sign in). */
  SIGNUPS_DISABLED: z.enum(["true", "false"]).optional(),
  /** Comma-separated emails and/or "@domain" entries allowed to sign up. */
  SIGNUP_ALLOWED_EMAILS: z.string().max(4000).optional(),
});

export type ServerEnv = z.infer<typeof schema> & {
  databaseMode: "pglite" | "postgres";
  authMode: "local" | "supabase";
};

let cached: ServerEnv | null = null;

function emptyToUndefined(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) out[k] = v === "" ? undefined : v;
  return out;
}

export function getEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(emptyToUndefined(process.env));
  if (!parsed.success) {
    // Never print values — only the names of invalid variables.
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid VentureOS configuration for: ${names}. See .env.example.`);
  }
  const keyProblems = supabaseKeyProblems(parsed.data);
  // Downstream code reads one name: the browser-safe key, whichever variable held it.
  const env = { ...parsed.data, NEXT_PUBLIC_SUPABASE_ANON_KEY: publicSupabaseKey(parsed.data) };
  const databaseMode = env.DATABASE_URL ? "postgres" : "pglite";
  const authMode = env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? "supabase" : "local";
  const problems = [...keyProblems, ...configProblems({ ...env, databaseMode, authMode }, { onVercel: !!process.env.VERCEL })];
  if (problems.length) throw new Error(problems.join(" "));
  cached = { ...env, databaseMode, authMode };
  return cached;
}

/** True when a Postgres URL points at a Supabase-hosted database. */
export function isSupabaseHostedUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.endsWith(".supabase.co") || host.endsWith(".supabase.com");
  } catch {
    return false;
  }
}

/**
 * Deployment-safety rules (pure, unit-tested). Messages name settings, never values.
 */
export function configProblems(
  env: Pick<ServerEnv, "NODE_ENV" | "DATABASE_URL" | "SESSION_SECRET" | "databaseMode" | "authMode">,
  runtime: { onVercel: boolean },
): string[] {
  const out: string[] = [];
  if (env.authMode === "supabase" && env.databaseMode !== "postgres") {
    out.push("Supabase Auth requires DATABASE_URL (the Supabase Postgres connection string) so that data lives in the same project.");
  }
  if (env.authMode === "local" && isSupabaseHostedUrl(env.DATABASE_URL)) {
    out.push(
      "DATABASE_URL points at Supabase but NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set. " +
        "Local auth would write accounts into Supabase's managed auth schema; configure Supabase Auth instead.",
    );
  }
  if (env.NODE_ENV === "production" && env.authMode === "local" && !env.SESSION_SECRET) {
    out.push("SESSION_SECRET (32+ chars) is required in production when using local authentication.");
  }
  if (runtime.onVercel && env.databaseMode === "pglite") {
    out.push("DATABASE_URL is required on Vercel: the embedded PGlite database would live on an ephemeral, per-instance filesystem and lose data.");
  }
  return out;
}

/**
 * Supabase key / project consistency rules (pure, unit-tested). Messages name
 * variables and key kinds, never values.
 */
export function supabaseKeyProblems(env: {
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
  DATABASE_URL?: string;
}): string[] {
  const out: string[] = [];
  for (const name of ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const) {
    if (isPrivilegedSupabaseKey(env[name])) {
      out.push(
        `${name} holds a Supabase SECRET / service-role key. NEXT_PUBLIC_ variables are sent to every browser and that key bypasses Row Level Security. ` +
          "Remove it, rotate it in the Supabase dashboard, and use the publishable key instead. This app never needs the secret key.",
      );
    }
  }
  const urlRef = projectRefFromSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  const dbRef = projectRefFromDatabaseUrl(env.DATABASE_URL);
  if (urlRef && dbRef && urlRef !== dbRef) {
    out.push("DATABASE_URL belongs to a different Supabase project than NEXT_PUBLIC_SUPABASE_URL. Auth users and data must live in the same project.");
  }
  return out;
}

/** For tests only. */
export function resetEnvCache() {
  cached = null;
}
