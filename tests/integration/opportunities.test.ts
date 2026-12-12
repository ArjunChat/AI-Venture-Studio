import { beforeAll, describe, expect, it } from "vitest";
import { setupTestDb, createUserWithOrg, addMember } from "../helpers/db";
import {
  archiveOpportunity, changeOpportunityStage, createOpportunity, getOpportunity, listOpportunities,
  restoreOpportunity, updateOpportunity, addNote, listNotes, saveAssumption, listAssumptions, addCompetitor, listCompetitors,
} from "@/lib/services/opportunities";
import type { AuthContext } from "@/lib/auth/types";

let owner: AuthContext;

beforeAll(async () => {
  await setupTestDb();
  owner = await createUserWithOrg();
});

describe("opportunities", () => {
  it("creates, reads, updates with category and tags", async () => {
    const { id } = await createOpportunity(owner, {
      title: "Invoice reconciliation for dental clinics",
      problemStatement: "Clinics spend hours matching insurer remittances",
      categoryName: "Healthcare ops",
      tags: "fintech, smb",
      estimatedTamUsd: "1200000",
    });
    const o = await getOpportunity(owner, id);
    expect(o.title).toContain("dental");
    expect(o.stage).toBe("inbox");
    expect(o.categoryName).toBe("Healthcare ops");
    expect(o.tags).toEqual(["fintech", "smb"]);
    expect(o.estimatedTamUsd).toBe(1200000);

    await updateOpportunity(owner, id, { title: "Remittance reconciliation for dental clinics", stage: "initial_research", tags: "fintech" });
    const u = await getOpportunity(owner, id);
    expect(u.stage).toBe("initial_research");
    expect(u.tags).toEqual(["fintech"]);
    expect(u.categoryName).toBeNull();
  });

  it("validates input", async () => {
    await expect(createOpportunity(owner, { title: "x" })).rejects.toMatchObject({ code: "validation" });
  });

  it("searches and filters", async () => {
    await createOpportunity(owner, { title: "Compliance tracking for food trucks", painPoints: "permit renewals are chaotic" });
    expect((await listOpportunities(owner, { q: "permit" })).map((o) => o.title)).toContain("Compliance tracking for food trucks");
    expect((await listOpportunities(owner, { stage: "initial_research" })).length).toBe(1);
    expect((await listOpportunities(owner, { tag: "fintech" })).length).toBe(1);
  });

  it("archives and restores, hiding archived from default lists", async () => {
    const { id } = await createOpportunity(owner, { title: "Archivable idea", stage: "problem_validation" });
    await archiveOpportunity(owner, id);
    expect((await listOpportunities(owner)).find((o) => o.id === id)).toBeUndefined();
    expect((await listOpportunities(owner, { includeArchived: true })).find((o) => o.id === id)).toBeDefined();
    await restoreOpportunity(owner, id);
    expect((await getOpportunity(owner, id)).stage).toBe("problem_validation");
  });

  it("blocks approval-gated stages without an approval (DB trigger)", async () => {
    const { id } = await createOpportunity(owner, { title: "Gated idea" });
    await expect(changeOpportunityStage(owner, id, { stage: "approved" })).rejects.toMatchObject({ code: "validation" });
    const { asUser } = await import("@/lib/services/base");
    await expect(asUser(owner, (tx) => tx.query(`update public.opportunities set stage='approved' where id=$1`, [id]))).rejects.toThrow(/requires an approved human approval/);
  });

  it("notes, assumptions and competitors", async () => {
    const { id } = await createOpportunity(owner, { title: "Workspace idea" });
    await addNote(owner, id, { body: "Spoke to two clinic managers" });
    await saveAssumption(owner, id, null, { statement: "Clinics will pay $200/month", kind: "hypothesis", topic: "willingness_to_pay" });
    await addCompetitor(owner, id, { name: "Legacy PMS", website: "https://example.com" });
    expect((await listNotes(owner, id)).length).toBe(1);
    expect((await listAssumptions(owner, id))[0].kind).toBe("hypothesis");
    expect((await listCompetitors(owner, id))[0].name).toBe("Legacy PMS");
  });

  it("enforces roles: viewers cannot write", async () => {
    const viewer = await addMember(owner, "viewer");
    await expect(createOpportunity(viewer, { title: "Viewer idea" })).rejects.toMatchObject({ code: "forbidden" });
    expect((await listOpportunities(viewer)).length).toBeGreaterThan(0);
  });

  it("isolates organizations (RLS)", async () => {
    const other = await createUserWithOrg("Other Studio");
    expect(await listOpportunities(other)).toEqual([]);
    const mine = (await listOpportunities(owner))[0];
    await expect(getOpportunity(other, mine.id)).rejects.toMatchObject({ code: "not_found" });
    // Even with a forged org id, RLS returns nothing.
    await expect(getOpportunity({ ...other, orgId: owner.orgId }, mine.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(createOpportunity({ ...other, orgId: owner.orgId }, { title: "Injected into another org" })).rejects.toBeTruthy();
  });

  it("writes audit logs atomically", async () => {
    const { asUser } = await import("@/lib/services/base");
    const logs = await asUser(owner, (tx) => tx.query<{ action: string }>(`select action from public.audit_logs where organization_id=$1`, [owner.orgId]));
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("opportunity.created");
    expect(actions).toContain("opportunity.stage_changed");
    expect(actions).toContain("opportunity.archived");
    await expect(asUser(owner, (tx) => tx.query(`delete from public.audit_logs where organization_id=$1`, [owner.orgId]))).rejects.toThrow();
    await expect(asUser(owner, (tx) => tx.query(`update public.audit_logs set summary='x' where organization_id=$1`, [owner.orgId]))).rejects.toThrow();
  });
});
