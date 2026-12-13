/**
 * The cloud-connection security checklist, as direct database access by a
 * signed-in user (the Supabase Data API threat model: raw SQL as role
 * "authenticated" with that user's JWT claims). Every item must be held by
 * the DATABASE, not only by the service layer.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { saveFundingProgram } from "@/lib/services/funding";
import { createVenture } from "@/lib/services/ventures";
import { toAppError } from "@/lib/errors";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let ownerA: AuthContext;
let adminA: AuthContext;
let analystA: AuthContext;
let ownerB: AuthContext;
let ventureA: string;
let ventureB: string;
let programA: string;

const asRaw = <T = Record<string, unknown>>(ctx: AuthContext, sql: string, params: unknown[] = []) =>
  db.withUser({ userId: ctx.userId }, (tx) => tx.query<T>(sql, params));
const count = async (ctx: AuthContext, table: string, orgId: string) =>
  (await asRaw<{ n: number }>(ctx, `select count(*)::int as n from public.${table} where organization_id = $1`, [orgId]))[0].n;

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  ownerA = await createUserWithOrg("Org A");
  adminA = await addMember(ownerA, "admin");
  analystA = await addMember(ownerA, "analyst");
  ownerB = await createUserWithOrg("Org B");
  ventureA = (await createVenture(adminA, { name: "Venture A" })).id;
  ventureB = (await createVenture(ownerB, { name: "Venture B" })).id;
  programA = (await saveFundingProgram(analystA, null, {
    name: "Example Program", sponsor: "Example Agency", programType: "federal_grant", officialUrl: "https://example.gov/p", eligibilityRules: "For-profit small business.",
  })).id;
});

describe("security checklist (database-enforced)", () => {
  it("anonymous callers cannot read or write any organization data", async () => {
    await expect(db.withService((tx) => tx.query("set local role anon; select * from public.organizations"))).rejects.toThrow();
    const grants = await db.withService((tx) =>
      tx.query<{ n: number }>(`select count(*)::int as n from information_schema.role_table_grants where grantee = 'anon' and table_schema in ('public','app')`),
    );
    expect(grants[0].n).toBe(0);
  });

  it("one organization cannot see another organization's records", async () => {
    for (const t of ["organizations", "ventures", "funding_programs", "audit_logs", "ai_execution_policies", "user_roles", "cost_events", "approvals"]) {
      const col = t === "organizations" ? "id" : "organization_id";
      const rows = await asRaw<{ n: number }>(ownerB, `select count(*)::int as n from public.${t} where ${col} = $1`, [ownerA.orgId]);
      expect(rows[0].n, t).toBe(0);
    }
    expect(await count(ownerA, "funding_programs", ownerA.orgId)).toBe(1);
  });

  it("cannot write into another organization", async () => {
    await expect(
      asRaw(ownerB, `insert into public.cost_events (organization_id, provider, cost_usd, created_by) values ($1, 'x', 1, $2)`, [ownerA.orgId, ownerB.userId]),
    ).rejects.toThrow(/row-level security/);
  });

  it("venture finances stay inside their organization (composite keys)", async () => {
    await expect(
      asRaw(ownerB, `insert into public.cost_events (organization_id, provider, cost_usd, venture_id, created_by) values ($1, 'x', 1, $2, $3)`, [ownerB.orgId, ventureA, ownerB.userId]),
    ).rejects.toThrow(/foreign key/);
    await asRaw(ownerB, `insert into public.cost_events (organization_id, provider, cost_usd, venture_id, created_by) values ($1, 'x', 1, $2, $3)`, [ownerB.orgId, ventureB, ownerB.userId]);
    expect(await count(ownerB, "cost_events", ownerB.orgId)).toBe(1);
  });

  it("users cannot forge an approval decision", async () => {
    await expect(
      asRaw(analystA, `insert into public.approvals (organization_id, approval_type, title, proposed_action, requested_by, status, decided_by, decided_at)
                       values ($1,'other','Forged','x',$2,'approved',$2,now())`, [analystA.orgId, analystA.userId]),
    ).rejects.toThrow(/pending/);
  });

  it("users cannot forge evidence verification by someone else", async () => {
    await expect(
      asRaw(adminA, `insert into public.legal_entities (organization_id, name, verification_basis, details_verified_by, details_verified_at)
                     values ($1, 'Forged applicant', 'claimed', $2, now())`, [adminA.orgId, ownerA.userId]),
    ).rejects.toThrow(/signed-in user/);
    // Verifying as yourself (an admin) is allowed.
    await asRaw(adminA, `insert into public.legal_entities (organization_id, name, verification_basis, details_verified_by, details_verified_at)
                         values ($1, 'Own applicant', 'checked documents', $2, now())`, [adminA.orgId, adminA.userId]);
  });

  it("users cannot bypass funding verification requirements", async () => {
    await expect(
      asRaw(analystA, `insert into public.funding_assessments (organization_id, program_id, venture_id, eligibility_status, eligibility_basis, eligibility_verified_by, eligibility_verified_at)
                       values ($1, $2, $3, 'verified_eligible', 'claimed', $4, now())`, [analystA.orgId, programA, ventureA, analystA.userId]),
    ).rejects.toThrow(/official source to be verified/);
    await expect(
      asRaw(analystA, `insert into public.funding_assessments (organization_id, program_id, venture_id, application_status)
                       values ($1, $2, $3, 'submitted_externally')`, [analystA.orgId, programA, ventureA]),
    ).rejects.toThrow(/approved funding application approval/);
  });

  it("non-owners cannot raise spending limits or release the emergency stop", async () => {
    // Owner creates the policy row with the emergency stop engaged.
    await asRaw(ownerA, `insert into public.ai_execution_policies (organization_id, emergency_stop, updated_by) values ($1, true, $2)`, [ownerA.orgId, ownerA.userId]);
    await expect(
      asRaw(adminA, `update public.ai_execution_policies set paid_monthly_budget_usd = 1000 where organization_id = $1`, [adminA.orgId]),
    ).rejects.toThrow(/only an owner/);
    await expect(
      asRaw(adminA, `update public.ai_execution_policies set emergency_stop = false where organization_id = $1 and emergency_stop`, [adminA.orgId]),
    ).rejects.toThrow(/only an owner/);
  });

  it("audit and approval history cannot be modified or deleted by normal users", async () => {
    for (const t of ["audit_logs", "approval_history"]) {
      await expect(asRaw(ownerA, `update public.${t} set organization_id = organization_id where organization_id = $1`, [ownerA.orgId]), t).rejects.toThrow(/permission denied/);
      await expect(asRaw(ownerA, `delete from public.${t} where organization_id = $1`, [ownerA.orgId]), t).rejects.toThrow(/permission denied/);
      await expect(asRaw(ownerA, `truncate public.${t}`), t).rejects.toThrow();
    }
    expect(await count(ownerA, "audit_logs", ownerA.orgId)).toBeGreaterThan(0);
  });

  it("errors never carry connection strings, keys or raw database messages", () => {
    const leaky = Object.assign(new Error("connect failed for postgresql://postgres.abc:SuperSecretPw@aws-0-x.pooler.supabase.com:6543/postgres key " + ["sb", "secret", "TESTONLY", "x".repeat(24)].join("_")), { code: "08006" });
    const e = toAppError(leaky);
    expect(e.message).not.toMatch(/SuperSecretPw|sb_secret_|postgresql:\/\//);
  });
});
