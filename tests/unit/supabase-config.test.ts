import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  classifySupabaseKey,
  describeDatabaseUrl,
  isPrivilegedSupabaseKey,
  projectRefFromDatabaseUrl,
  projectRefFromSupabaseUrl,
  publicSupabaseKey,
} from "@/lib/config/supabase-keys";
import { supabaseKeyProblems } from "@/lib/config/env";
import { BUNDLE_LAST_VERSION, bundledMigrations, buildMigrationBundle, buildMigrationParts, splitSqlStatements } from "@/lib/db/bundle";
import { loadMigrations } from "@/lib/db/migrate";
import { readdirSync } from "node:fs";
import { buildCsp } from "@/lib/security/csp";
import { safeRedirectPath } from "@/lib/security/redirect";

// Obviously fake fixtures (never real keys).
const fakeJwt = (role: string) =>
  ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ role, iss: "test" })).toString("base64url"), "fakesignature"].join(".");
// Assembled at runtime so no key-shaped literal sits in the repository.
const fake = (prefix: string) => ["sb", prefix, "TESTONLY", "x".repeat(24)].join("_");
const PUB = fake("publishable");
const SECRET = fake("secret");

describe("Supabase key classification", () => {
  it("recognises every key kind", () => {
    expect(classifySupabaseKey(PUB)).toBe("publishable");
    expect(classifySupabaseKey(SECRET)).toBe("secret");
    expect(classifySupabaseKey(fakeJwt("anon"))).toBe("legacy-anon");
    expect(classifySupabaseKey(fakeJwt("service_role"))).toBe("legacy-service-role");
    expect(classifySupabaseKey("garbage")).toBe("unknown");
    expect(classifySupabaseKey(undefined)).toBe("unknown");
  });
  it("flags only RLS-bypassing keys as privileged", () => {
    expect(isPrivilegedSupabaseKey(SECRET)).toBe(true);
    expect(isPrivilegedSupabaseKey(fakeJwt("service_role"))).toBe(true);
    expect(isPrivilegedSupabaseKey(PUB)).toBe(false);
    expect(isPrivilegedSupabaseKey(fakeJwt("anon"))).toBe(false);
  });
  it("prefers the publishable-key variable and falls back to the anon one", () => {
    expect(publicSupabaseKey({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUB, NEXT_PUBLIC_SUPABASE_ANON_KEY: "x".repeat(30) })).toBe(PUB);
    expect(publicSupabaseKey({ NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "", NEXT_PUBLIC_SUPABASE_ANON_KEY: PUB })).toBe(PUB);
    expect(publicSupabaseKey({})).toBeUndefined();
  });
});

describe("Supabase project refs and connection strings", () => {
  it("extracts refs", () => {
    expect(projectRefFromSupabaseUrl("https://abcdef123.supabase.co")).toBe("abcdef123");
    expect(projectRefFromSupabaseUrl("https://example.com")).toBeNull();
    expect(projectRefFromDatabaseUrl("postgresql://postgres.abcdef123:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres")).toBe("abcdef123");
    expect(projectRefFromDatabaseUrl("postgresql://postgres:pw@db.abcdef123.supabase.co:5432/postgres")).toBe("abcdef123");
    expect(projectRefFromDatabaseUrl("postgresql://u:pw@localhost:5432/db")).toBeNull();
  });
  it("describes connection strings without credentials", () => {
    const d = describeDatabaseUrl("postgresql://postgres.abc:SuperSecretPw@aws-0-us-east-1.pooler.supabase.com:6543/postgres");
    expect(d).toEqual({ host: "aws-0-us-east-1.pooler.supabase.com", port: "6543", kind: "transaction-pooler" });
    expect(JSON.stringify(d)).not.toContain("SuperSecretPw");
    expect(describeDatabaseUrl("postgresql://postgres.abc:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres").kind).toBe("session-pooler");
    expect(describeDatabaseUrl("postgresql://postgres:pw@db.abc.supabase.co:5432/postgres").kind).toBe("direct");
  });
});

describe("supabaseKeyProblems", () => {
  const url = "https://abcdef123.supabase.co";
  it("accepts a publishable key and a matching database", () => {
    expect(
      supabaseKeyProblems({
        NEXT_PUBLIC_SUPABASE_URL: url,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUB,
        DATABASE_URL: "postgresql://postgres.abcdef123:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
      }),
    ).toEqual([]);
  });
  it("refuses a secret or service-role key in a browser variable, without echoing it", () => {
    for (const bad of [SECRET, fakeJwt("service_role")]) {
      for (const name of ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const) {
        const problems = supabaseKeyProblems({ NEXT_PUBLIC_SUPABASE_URL: url, [name]: bad });
        expect(problems.join()).toMatch(/SECRET \/ service-role key/);
        expect(problems.join()).not.toContain(bad);
      }
    }
  });
  it("refuses a database from another project", () => {
    const p = supabaseKeyProblems({
      NEXT_PUBLIC_SUPABASE_URL: url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUB,
      DATABASE_URL: "postgresql://postgres.zzzz999:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
    });
    expect(p.join()).toMatch(/different Supabase project/);
    expect(p.join()).not.toContain("pw@");
  });
});

describe("Supabase SQL bundle", () => {
  const root = path.resolve(__dirname, "../..");
  it("matches the migrations (run `npm run db:bundle` after changing a migration)", () => {
    const committed = readFileSync(path.join(root, "supabase/bundle/initial_schema.sql"), "utf8");
    expect(committed).toBe(buildMigrationBundle(root));
  });
  it("is one guarded transaction without the local-only shim", () => {
    const b = buildMigrationBundle(root);
    expect(b.trimStart().split("\n").find((l) => !l.startsWith("--"))).toBe("begin;");
    expect(b.trimEnd().endsWith("commit;")).toBe(true);
    expect(b).toContain("supabase_auth_admin");
    expect(b).not.toContain("LOCAL DEVELOPMENT ONLY");
    expect(b).not.toMatch(/create\s+table\s+(if\s+not\s+exists\s+)?auth\.users/i);
  });
});

describe("phone-paste SQL parts", () => {
  const root = path.resolve(__dirname, "../..");
  const parts = buildMigrationParts(root);

  it("committed part files match the migrations (run `npm run db:bundle`)", () => {
    const dir = path.join(root, "supabase/bundle/parts");
    expect(readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()).toEqual(parts.map((p) => `part-${p.part}-of-${p.of}.sql`).sort());
    for (const p of parts) expect(readFileSync(path.join(dir, `part-${p.part}-of-${p.of}.sql`), "utf8"), `part ${p.part}`).toBe(p.sql);
  });

  it("is frozen: later migrations are left to the runner", () => {
    const all = loadMigrations(root, false).map((m) => m.version);
    const bundled = bundledMigrations(root).map((m) => m.version);
    expect(bundled.at(-1)).toBe(BUNDLE_LAST_VERSION);
    expect(all.slice(0, bundled.length)).toEqual(bundled);
    expect(parts).toHaveLength(8);
  });

  it("parts are small enough to copy on a phone", () => {
    for (const p of parts) expect(Buffer.byteLength(p.sql), `part ${p.part}`).toBeLessThan(16_000);
  });

  it("together they contain every migration statement exactly once, in order", () => {
    const expected = bundledMigrations(root).flatMap((m) => splitSqlStatements(m.sql).map((s) => s.trim()));
    const joined = parts.map((p) => p.sql).join("\n");
    let from = 0;
    for (const st of expected) {
      const at = joined.indexOf(st, from);
      expect(at, st.slice(0, 80)).toBeGreaterThanOrEqual(from);
      from = at + st.length;
    }
    expect(parts.flatMap((p) => p.completes)).toEqual(bundledMigrations(root).map((m) => m.version));
  });

  it("every part is one guarded transaction that announces itself", () => {
    for (const p of parts) {
      const stmts = splitSqlStatements(p.sql).map((s) => s.replace(/--[^\n]*/g, "").trim());
      expect(stmts[0]).toBe("begin;");
      expect(stmts.filter((s) => s === "commit;")).toHaveLength(1);
      expect(p.sql).toContain(`if done < ${p.part - 1} then`);
      expect(p.sql).toContain(`insert into app.schema_bundle_progress (part, of_parts) values (${p.part}, ${p.of});`);
      expect(stmts.at(-1)).toMatch(new RegExp(`part ${p.part} of ${p.of} applied`));
      expect(p.sql.trimEnd().endsWith(`-- END OF PART ${p.part} OF ${p.of}`)).toBe(true);
    }
  });

  it("splitSqlStatements respects quotes, dollar bodies and comments, and rejects truncation", () => {
    const sql = "select ';'; -- c;\ncreate function f() returns int language sql as $x$ select 1; $x$;\nselect \"a;b\";";
    expect(splitSqlStatements(sql)).toHaveLength(3);
    expect(splitSqlStatements(sql).join("")).toBe(sql);
    expect(() => splitSqlStatements("create function f() as $$ select 1;")).toThrow(/Unterminated/);
    expect(() => splitSqlStatements("select 1; select")).toThrow(/Incomplete/);
  });
});

describe("Content-Security-Policy", () => {
  it("locks down production", () => {
    const csp = buildCsp({ dev: false });
    for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "connect-src 'self'", "upgrade-insecure-requests"]) {
      expect(csp).toContain(d);
    }
    expect(csp).not.toContain("unsafe-eval");
  });
  it("allows dev tooling only in development", () => {
    const csp = buildCsp({ dev: true });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});

describe("safeRedirectPath", () => {
  it("only allows same-site relative paths", () => {
    expect(safeRedirectPath("/onboarding")).toBe("/onboarding");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "", null, 42]) expect(safeRedirectPath(bad)).toBe("/");
  });
});
