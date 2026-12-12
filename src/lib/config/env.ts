import "server-only";
import { z } from "zod";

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
  const env = parsed.data;
  const databaseMode = env.DATABASE_URL ? "postgres" : "pglite";
  const authMode = env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? "supabase" : "local";
  if (authMode === "supabase" && databaseMode !== "postgres") {
    throw new Error(
      "Supabase Auth requires DATABASE_URL (the Supabase Postgres connection string) so that data lives in the same project.",
    );
  }
  if (env.NODE_ENV === "production" && authMode === "local" && !env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET (32+ chars) is required in production when using local authentication.");
  }
  cached = { ...env, databaseMode, authMode };
  return cached;
}

/** For tests only. */
export function resetEnvCache() {
  cached = null;
}
