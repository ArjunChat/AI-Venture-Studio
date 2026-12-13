import type { Role } from "@/lib/domain/constants";

const RANK: Record<Role, number> = { viewer: 1, analyst: 2, admin: 3, owner: 4 };

/** Minimum role required for each capability. Mirrors the RLS policies. */
export const PERMISSIONS = {
  "workspace.read": "viewer",
  "opportunity.write": "analyst",
  "evidence.write": "analyst",
  "evidence.verify": "analyst",
  "research.write": "analyst",
  "score.write": "analyst",
  "approval.request": "analyst",
  "approval.decide": "admin",
  "agent.run": "analyst",
  "agent.configure": "admin",
  "venture.write": "admin",
  "cost.record": "admin",
  "budget.manage": "admin",
  "scoring.configure": "admin",
  "settings.manage": "admin",
  "members.manage": "owner",
  "funding.write": "analyst",
  "funding.delete": "admin",
  "entity.manage": "admin",
} as const satisfies Record<string, Role>;

export type Permission = keyof typeof PERMISSIONS;

export function hasRole(role: Role | null | undefined, min: Role): boolean {
  return !!role && RANK[role] >= RANK[min];
}

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return hasRole(role, PERMISSIONS[permission]);
}
