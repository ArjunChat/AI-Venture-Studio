/**
 * PGlite -> Supabase migration path, exercised PGlite -> PGlite: the target
 * stands in for a Supabase project whose users signed up separately (so they
 * have *different* ids than in the source).
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PGliteDatabase } from "@/lib/db/pglite";
import { runMigrations } from "@/lib/db/migrate";
import { exportOrganization, importOrganization, type OrgExport } from "@/lib/db/transfer";
import { createOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { decideApproval, requestApproval } from "@/lib/services/approvals";
import type { AuthContext } from "@/lib/auth/types";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let source: PGliteDatabase;
let target: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let exported: OrgExport;

async function targetUser(email: string) {
  return target.withService(async (tx) => (await tx.query<{ id: string }>(`insert into auth.users (email) values ($1) returning id`, [email]))[0].id);
}
const count = (db: PGliteDatabase, sql: string, p: unknown[] = []) =>
  db.withService(async (tx) => (await tx.query<{ n: number }>(sql, p))[0].n);

beforeAll(async () => {
  source = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Transfer");
  analyst = await addMember(owner, "analyst");
  const { id: opp } = await createOpportunity(analyst, { title: "Portable opportunity", tags: "b2b, fintech" });
  await createEvidence(analyst, { opportunityId: opp, title: "Verified source", category: "other", evidenceStatus: "verified_fact", sourceUrl: "https://example.com" });
  const { id: appr } = await requestApproval(analyst, { approvalType: "opportunity_approval", title: "Approve portable", proposedAction: "Proceed", opportunityId: opp });
  await decideApproval(owner, appr, { decision: "approved" });

  target = await PGliteDatabase.open();
  await runMigrations(target, { applyLocalShim: true, rootDir: path.resolve(__dirname, "../..") });
});

describe("organization export", () => {
  it("is complete and contains no credentials", async () => {
    exported = await exportOrganization(source, owner.orgId);
    const json = JSON.stringify(exported);
    expect(json).not.toMatch(/scrypt\$|encrypted_password/);
    const rows = (n: string) => exported.tables.find((t) => t.name === n)!.rows.length;
    expect(rows("opportunities")).toBe(1);
    expect(rows("opportunity_score_dimensions")).toBe(12);
    expect(rows("approval_history")).toBeGreaterThanOrEqual(2);
    expect(exported.users.map((u) => u.email).sort()).toEqual([owner.email, analyst.email].sort());
    // dependency order: parents before children
    const order = exported.tables.map((t) => t.name);
    expect(order.indexOf("opportunities")).toBeLessThan(order.indexOf("opportunity_evidence"));
    expect(order.indexOf("approvals")).toBeLessThan(order.indexOf("approval_history"));
  });
});

describe("organization import", () => {
  it("refuses while users are missing in the target, changing nothing", async () => {
    const plan = await importOrganization(target, exported, { dryRun: false });
    expect(plan.applied).toBe(false);
    expect(plan.missingUsers.sort()).toEqual([owner.email, analyst.email].sort());
    expect(await count(target, "select count(*)::int as n from public.organizations")).toBe(0);
  });

  it("dry run reports a clean plan once users exist", async () => {
    await targetUser(owner.email);
    await targetUser(analyst.email);
    const plan = await importOrganization(target, exported);
    expect(plan.problems).toEqual([]);
    expect(plan.applied).toBe(false);
    expect(await count(target, "select count(*)::int as n from public.organizations")).toBe(0);
  });

  it("applies atomically and re-maps user ids", async () => {
    const plan = await importOrganization(target, exported, { dryRun: false });
    expect(plan.applied).toBe(true);
    for (const t of exported.tables) {
      expect(await count(target, `select count(*)::int as n from public.${t.name} where organization_id = $1`, [owner.orgId]), t.name).toBe(t.rows.length);
    }
    const newAnalystId = await target.withService(async (tx) => (await tx.query<{ id: string }>(`select id from public.users where email = $1`, [analyst.email]))[0].id);
    expect(newAnalystId).not.toBe(analyst.userId);
    const verifier = await target.withService(async (tx) => (await tx.query<{ v: string }>(`select verified_by as v from public.opportunity_evidence`))[0].v);
    expect(verifier).toBe(newAnalystId);
    // RLS works for the re-mapped user in the target.
    const visible = await target.withUser({ userId: newAnalystId }, (tx) => tx.query(`select title from public.opportunities`));
    expect(visible).toEqual([{ title: "Portable opportunity" }]);
    // The approval gate state survived: the opportunity is approved.
    const stage = await target.withService(async (tx) => (await tx.query<{ stage: string }>(`select stage from public.opportunities`))[0].stage);
    expect(stage).toBe("approved");
  });

  it("never overwrites: a second import is refused", async () => {
    const plan = await importOrganization(target, exported, { dryRun: false });
    expect(plan.applied).toBe(false);
    expect(plan.problems.join()).toMatch(/already exists/);
  });

  it("refuses a target missing migrations", async () => {
    const plan = await importOrganization(target, { ...exported, migrations: [...exported.migrations, "29990101000000_future"] });
    expect(plan.problems.join()).toMatch(/missing migrations/);
  });
});
