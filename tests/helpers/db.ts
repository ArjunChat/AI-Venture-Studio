import path from "node:path";
import { PGliteDatabase } from "@/lib/db/pglite";
import { runMigrations } from "@/lib/db/migrate";
import { setDbForTesting } from "@/lib/db";
import { createOrganization, registerLocalUser } from "@/lib/services/accounts";
import type { AuthContext } from "@/lib/auth/types";
import type { Role } from "@/lib/domain/constants";

/** Fresh in-memory PGlite with all migrations applied, injected as the app database. */
export async function setupTestDb() {
  const db = await PGliteDatabase.open();
  await runMigrations(db, { applyLocalShim: true, rootDir: path.resolve(__dirname, "../..") });
  setDbForTesting(db);
  return db;
}

let counter = 0;

/** Registers a user and (optionally) a new organization they own. */
export async function createUserWithOrg(orgName = "Test Studio"): Promise<AuthContext> {
  counter++;
  const email = `user${counter}-${Date.now()}@example.test`;
  const user = await registerLocalUser({ email, password: "correct-horse-battery", fullName: `User ${counter}` });
  const org = await createOrganization(user, { name: `${orgName} ${counter}` });
  return { userId: user.id, email, fullName: `User ${counter}`, orgId: org.id, orgName, orgSlug: org.slug, role: "owner" };
}

/** Adds a new member with a role to an existing org context (via the owner). */
export async function addMember(owner: AuthContext, role: Role): Promise<AuthContext> {
  const { addMemberLocal } = await import("@/lib/services/accounts");
  counter++;
  const email = `member${counter}-${Date.now()}@example.test`;
  await addMemberLocal(owner, { email, fullName: `Member ${counter}`, role, password: "correct-horse-battery" });
  const db = (await import("@/lib/db")).getDb;
  const id = await (await db()).withService(async (tx) => (await tx.query<{ id: string }>(`select id from auth.users where email = $1`, [email]))[0].id);
  return { ...owner, userId: id, email, fullName: `Member ${counter}`, role };
}
