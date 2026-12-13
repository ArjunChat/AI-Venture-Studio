import { describe, expect, it } from "vitest";
import { configProblems, isSupabaseHostedUrl } from "@/lib/config/env";
import { findDestructiveStatements } from "@/lib/db/migrate";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const base = { NODE_ENV: "development" as const, DATABASE_URL: undefined, SESSION_SECRET: undefined, databaseMode: "pglite" as const, authMode: "local" as const };
const SB = "postgresql://postgres.abc:pw@aws-0-us-east-1.pooler.supabase.com:6543/postgres";

describe("deployment configuration rules", () => {
  it("zero-config local development is valid", () => {
    expect(configProblems(base, { onVercel: false })).toEqual([]);
  });
  it("PGlite is refused on Vercel (ephemeral filesystem)", () => {
    expect(configProblems(base, { onVercel: true }).join()).toMatch(/DATABASE_URL is required on Vercel/);
  });
  it("a Supabase database requires Supabase Auth", () => {
    const p = configProblems({ ...base, DATABASE_URL: SB, databaseMode: "postgres" }, { onVercel: false });
    expect(p.join()).toMatch(/configure Supabase Auth/);
    expect(p.join()).not.toContain("pw"); // never echo values
    expect(configProblems({ ...base, DATABASE_URL: SB, databaseMode: "postgres", authMode: "supabase" }, { onVercel: true })).toEqual([]);
  });
  it("production local auth needs SESSION_SECRET", () => {
    expect(configProblems({ ...base, NODE_ENV: "production" }, { onVercel: false }).join()).toMatch(/SESSION_SECRET/);
  });
  it("recognises Supabase hosts only", () => {
    expect(isSupabaseHostedUrl(SB)).toBe(true);
    expect(isSupabaseHostedUrl("postgresql://u:p@db.abcd.supabase.co:5432/postgres")).toBe(true);
    expect(isSupabaseHostedUrl("postgresql://u:p@localhost:5432/x")).toBe(false);
    expect(isSupabaseHostedUrl("not a url")).toBe(false);
  });
});

describe("migration safety", () => {
  it("flags data-destroying statements but not truncate guards or comments", () => {
    expect(findDestructiveStatements("-- drop table x\ncreate trigger t before truncate on public.a for each statement execute function f();")).toEqual([]);
    expect(findDestructiveStatements("drop table public.x; alter table y drop column z;")).toHaveLength(2);
  });
  it("no shipped migration is destructive", () => {
    const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
    for (const f of readdirSync(dir)) expect(findDestructiveStatements(readFileSync(path.join(dir, f), "utf8")), f).toEqual([]);
  });
});
