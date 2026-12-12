import type { Role } from "@/lib/domain/constants";

/** The authenticated principal for one request, scoped to one organization. */
export interface AuthContext {
  userId: string;
  email: string;
  fullName: string | null;
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: Role;
}

export interface Membership {
  orgId: string;
  orgName: string;
  orgSlug: string;
  role: Role;
}
