/**
 * Funding Intelligence guard rails: no "verified" claims without a verified
 * official source and a verified applicant entity, and no "submitted" status
 * without an approved funding_application approval — enforced by the
 * services AND by the database (direct-write threat model).
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import {
  listFundingAssessments, listLegalEntities, requestFundingApplicationApproval, saveFundingAssessment, saveFundingProgram, saveLegalEntity,
} from "@/lib/services/funding";
import { decideApproval } from "@/lib/services/approvals";
import { createVenture, getVenture } from "@/lib/services/ventures";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let admin: AuthContext;
let analyst: AuthContext;
let entityId: string;
let programId: string;
let ventureId: string;

const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const program = (o: Record<string, unknown> = {}) => ({
  name: "Example Innovation Grant", sponsor: "Example Agency", programType: "federal_grant", officialUrl: "https://example.gov/grant",
  eligibilityRules: "For-profit small business; majority US-owned.", ...o,
});

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Funding");
  admin = await addMember(owner, "admin");
  analyst = await addMember(owner, "analyst");
  ventureId = (await createVenture(admin, { name: "Pilot venture" })).id;
});

describe("legal entities", () => {
  it("only admins record applicant entities; nothing is assumed about structure", async () => {
    await expect(saveLegalEntity(analyst, null, { name: "Founder (unincorporated)" })).rejects.toThrow();
    entityId = (await saveLegalEntity(admin, null, { name: "Founder (unincorporated)" })).id;
    const [e] = await listLegalEntities(analyst);
    expect(e).toMatchObject({ entityType: "unincorporated_individual", status: "unincorporated", detailsVerifiedAt: null, isForProfit: null });
  });

  it("verifying requires a basis and stamps the signed-in user", async () => {
    await expect(saveLegalEntity(admin, entityId, { name: "Founder (unincorporated)", markVerified: "on" })).rejects.toThrow(/verified/);
    await saveLegalEntity(admin, entityId, {
      name: "Founder (unincorporated)", jurisdictionCountry: "US", principalLocation: "Example City", markVerified: "on",
      verificationBasis: "Founder's own residence; no entity formed.",
    });
    const [e] = await listLegalEntities(admin);
    expect(e.detailsVerifiedAt).toBeTruthy();
    // Direct write naming someone else as verifier is refused.
    await expect(asRaw(admin, `update public.legal_entities set details_verified_by = $2, details_verified_at = now() where id = $1`, [entityId, owner.userId]))
      .rejects.toThrow(/signed-in user/);
  });

  it("ventures can point at their applicant entity", async () => {
    const { updateVenture } = await import("@/lib/services/ventures");
    await updateVenture(admin, ventureId, { name: "Pilot venture", legalEntityId: entityId, ownershipNotes: "100% founder-owned (self-reported)" });
    const { venture } = await getVenture(analyst, ventureId);
    expect(venture).toMatchObject({ legalEntityId: entityId, legalEntityName: "Founder (unincorporated)" });
  });
});

describe("funding programs and assessments", () => {
  it("programs start unverified; verifying needs an https official URL", async () => {
    programId = (await saveFundingProgram(analyst, null, program())).id;
    await expect(saveFundingProgram(analyst, null, program({ officialUrl: "http://example.gov", sourceStatus: "verified" }))).rejects.toThrow();
    await expect(saveFundingProgram(analyst, null, program({ officialUrl: undefined, sourceStatus: "verified" }))).rejects.toThrow();
  });

  it("verified eligibility is refused until the source and applicant are verified", async () => {
    await expect(saveFundingAssessment(analyst, null, {
      programId, ventureId, legalEntityId: entityId, eligibilityStatus: "verified_eligible", eligibilityBasis: "Read the rules",
    })).rejects.toThrow(/official source/);
    // The database refuses it too, even for a direct write.
    await expect(asRaw(analyst, `insert into public.funding_assessments (organization_id, program_id, legal_entity_id, eligibility_status, eligibility_basis, eligibility_verified_by, eligibility_verified_at)
                                 values ($1,$2,$3,'verified_eligible','x',$4,now())`, [owner.orgId, programId, entityId, analyst.userId]))
      .rejects.toThrow(/official source/);
    // Potential eligibility needs no verification.
    const { id } = await saveFundingAssessment(analyst, null, { programId, ventureId, legalEntityId: entityId, eligibilityStatus: "potentially_eligible" });
    expect(id).toBeTruthy();
  });

  it("with a verified source and applicant, verified eligibility is recorded by the signed-in user", async () => {
    await saveFundingProgram(analyst, programId, program({ sourceStatus: "verified", sourceNote: "Checked the solicitation page" }));
    const [a] = await listFundingAssessments(analyst, { programId });
    await expect(saveFundingAssessment(analyst, a.id, { programId, ventureId, legalEntityId: entityId, eligibilityStatus: "verified_eligible" }))
      .rejects.toThrow(); // basis required
    await saveFundingAssessment(analyst, a.id, {
      programId, ventureId, legalEntityId: entityId, eligibilityStatus: "verified_eligible", eligibilityBasis: "Program officer confirmed by email",
    });
    const [b] = await listFundingAssessments(analyst, { programId });
    expect(b.eligibilityStatus).toBe("verified_eligible");
    expect(b.eligibilityVerifiedByName).toBeTruthy();
    await expect(asRaw(analyst, `update public.funding_assessments set eligibility_verified_by = $2 where id = $1`, [a.id, owner.userId]))
      .rejects.toThrow(/signed-in user/);
  });

  it("marking a program outdated withdraws verified eligibility", async () => {
    await saveFundingProgram(analyst, programId, program({ sourceStatus: "outdated" }));
    const [a] = await listFundingAssessments(analyst, { programId });
    expect(a.eligibilityStatus).toBe("needs_confirmation");
    expect(a.eligibilityVerifiedAt).toBeNull();
  });

  it("recording a submission requires an approved funding application approval", async () => {
    const [a] = await listFundingAssessments(analyst, { programId });
    const base = { programId, ventureId, legalEntityId: entityId, eligibilityStatus: "needs_confirmation" };
    await expect(saveFundingAssessment(analyst, a.id, { ...base, applicationStatus: "submitted_externally" })).rejects.toThrow(/approval/);
    await expect(asRaw(analyst, `update public.funding_assessments set application_status = 'submitted_externally' where id = $1`, [a.id]))
      .rejects.toThrow(/approved funding application approval/);
    const { approvalId } = await requestFundingApplicationApproval(analyst, a.id);
    await expect(requestFundingApplicationApproval(analyst, a.id)).rejects.toThrow(/already exists/);
    await expect(saveFundingAssessment(analyst, a.id, { ...base, applicationStatus: "submitted_externally" })).rejects.toThrow(/approval/);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "Go ahead" });
    await saveFundingAssessment(analyst, a.id, { ...base, applicationStatus: "submitted_externally" });
    const [b] = await listFundingAssessments(analyst, { programId });
    expect(b).toMatchObject({ applicationStatus: "submitted_externally", approvalStatus: "approved" });
  });

  it("viewers can read but not write", async () => {
    const viewer = await addMember(owner, "viewer");
    expect((await listFundingAssessments(viewer)).length).toBe(1);
    await expect(saveFundingProgram(viewer, null, program())).rejects.toThrow();
    const rows = await asRaw(viewer, `update public.funding_programs set name = 'x' where id = $1 returning id`, [programId]);
    expect(rows).toHaveLength(0);
  });
});
