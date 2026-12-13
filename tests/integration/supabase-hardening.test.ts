/**
 * Supabase exposes public tables through its Data API, so a signed-in user
 * can write rows directly with their JWT, bypassing the service layer. These
 * tests act as such a client (raw SQL as role "authenticated" with the user's
 * claims) and check the database itself holds the line.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import { createEvidence } from "@/lib/services/evidence";
import { createOpportunity } from "@/lib/services/opportunities";
import { addExistingMember, addMemberLocal, ensureProfile, signupAllowed } from "@/lib/services/accounts";
import type { AuthContext } from "@/lib/auth/types";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let oppId: string;

const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) =>
  db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Hardening");
  analyst = await addMember(owner, "analyst");
  oppId = (await createOpportunity(analyst, { title: "Direct API probe" })).id;
});

describe("direct database access (Data API threat model)", () => {
  it("cannot TRUNCATE append-only or any other table", async () => {
    await expect(asRaw(owner, "truncate public.audit_logs")).rejects.toThrow();
    await expect(asRaw(owner, "truncate public.approval_history")).rejects.toThrow();
    await expect(asRaw(owner, "truncate public.opportunities cascade")).rejects.toThrow();
  });

  it("the anon role has no table privileges", async () => {
    const rows = await db.withService((tx) =>
      tx.query<{ n: number }>(`select count(*)::int as n from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'`),
    );
    expect(rows[0].n).toBe(0);
  });

  it("cannot record someone else as the verifier of evidence", async () => {
    await expect(
      asRaw(analyst, `insert into public.opportunity_evidence (organization_id, opportunity_id, title, category, evidence_status, source_url, verified_by, verified_at)
                      values ($1, $2, 'Forged verification', 'other', 'verified_fact', 'https://example.com', $3, now())`,
        [analyst.orgId, oppId, owner.userId]),
    ).rejects.toThrow(/verified by the signed-in user/);
    // Verifying as yourself works (same as the service does).
    await asRaw(analyst, `insert into public.opportunity_evidence (organization_id, opportunity_id, title, category, evidence_status, source_url, verified_by, verified_at)
                          values ($1, $2, 'Own verification', 'other', 'verified_fact', 'https://example.com', $3, now())`,
      [analyst.orgId, oppId, analyst.userId]);
  });

  it("the service path still verifies evidence normally", async () => {
    const { id } = await createEvidence(analyst, { opportunityId: oppId, title: "Service verified", category: "other", evidenceStatus: "verified_fact", sourceUrl: "https://example.com/a" });
    expect(id).toBeTruthy();
  });

  it("cannot request an approval on someone else's behalf or pre-approve it", async () => {
    await expect(
      asRaw(analyst, `insert into public.approvals (organization_id, approval_type, title, proposed_action, requested_by) values ($1,'other','Forged','x',$2)`, [analyst.orgId, owner.userId]),
    ).rejects.toThrow(/own behalf/);
    await expect(
      asRaw(analyst, `insert into public.approvals (organization_id, approval_type, title, proposed_action, requested_by, status, decided_by, decided_at) values ($1,'other','Pre-approved','x',$2,'approved',$2,now())`, [analyst.orgId, analyst.userId]),
    ).rejects.toThrow(/pending/);
  });

  it("cannot write audit entries as another user", async () => {
    await expect(
      asRaw(analyst, `insert into public.audit_logs (organization_id, actor_id, action, entity_type, summary) values ($1,$2,'x.y','x','forged')`, [analyst.orgId, owner.userId]),
    ).rejects.toThrow();
  });
});

describe("Supabase-mode account helpers", () => {
  it("back-fills a missing profile idempotently", async () => {
    const id = await db.withService(async (tx) => {
      // Simulate a Supabase user created before the profile trigger existed.
      await tx.query("alter table auth.users disable trigger on_auth_user_created");
      const r = await tx.query<{ id: string }>(`insert into auth.users (email) values ('legacy@example.test') returning id`);
      await tx.query("alter table auth.users enable trigger on_auth_user_created");
      return r[0].id;
    });
    await ensureProfile({ id, email: "Legacy@example.test" });
    await ensureProfile({ id, email: "legacy@example.test" });
    const rows = await db.withService((tx) => tx.query<{ email: string }>(`select email from public.users where id = $1`, [id]));
    expect(rows).toEqual([{ email: "legacy@example.test" }]);
  });

  it("adds an existing user by email; unknown emails are refused", async () => {
    await addExistingMember(owner, { email: "legacy@example.test", role: "viewer" });
    await expect(addExistingMember(owner, { email: "legacy@example.test", role: "viewer" })).rejects.toThrow(/already a member/);
    await expect(addExistingMember(owner, { email: "nobody@example.test", role: "viewer" })).rejects.toThrow(/sign up first/);
    await expect(addExistingMember(analyst, { email: "legacy@example.test", role: "viewer" })).rejects.toThrow();
  });

  it("local member creation still works in local mode", async () => {
    await addMemberLocal(owner, { email: "local@example.test", fullName: "Local Person", role: "viewer", password: "another-long-password" });
  });
});

describe("signupAllowed", () => {
  it("is open by default, closable, and supports an allowlist", () => {
    expect(signupAllowed("a@x.com", {})).toBe(true);
    expect(signupAllowed("a@x.com", { SIGNUPS_DISABLED: "true" })).toBe(false);
    const env = { SIGNUP_ALLOWED_EMAILS: "founder@gmail.com, @studio.example" };
    expect(signupAllowed("Founder@gmail.com", env)).toBe(true);
    expect(signupAllowed("x@studio.example", env)).toBe(true);
    expect(signupAllowed("x@evil.example", env)).toBe(false);
  });
});
