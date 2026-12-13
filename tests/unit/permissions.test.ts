import { describe, expect, it } from "vitest";
import { can, hasRole, PERMISSIONS } from "@/lib/auth/permissions";

describe("role hierarchy", () => {
  it("orders viewer < analyst < admin < owner", () => {
    expect(hasRole("owner", "admin")).toBe(true);
    expect(hasRole("admin", "admin")).toBe(true);
    expect(hasRole("analyst", "admin")).toBe(false);
    expect(hasRole("viewer", "analyst")).toBe(false);
    expect(hasRole(null, "viewer")).toBe(false);
    expect(hasRole(undefined, "viewer")).toBe(false);
  });
});

describe("permissions", () => {
  it("viewers are read-only", () => {
    for (const p of Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]) {
      expect(can("viewer", p)).toBe(p === "workspace.read");
    }
  });
  it("analysts can research and request approvals but not decide or spend", () => {
    expect(can("analyst", "opportunity.write")).toBe(true);
    expect(can("analyst", "approval.request")).toBe(true);
    expect(can("analyst", "agent.run")).toBe(true);
    expect(can("analyst", "approval.decide")).toBe(false);
    expect(can("analyst", "cost.record")).toBe(false);
    expect(can("analyst", "budget.manage")).toBe(false);
    expect(can("analyst", "venture.write")).toBe(false);
  });
  it("only owners manage members", () => {
    expect(can("admin", "members.manage")).toBe(false);
    expect(can("owner", "members.manage")).toBe(true);
  });
});
