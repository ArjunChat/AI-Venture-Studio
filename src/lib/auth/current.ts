import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getEnv } from "@/lib/config/env";
import { getDb } from "@/lib/db";
import { ORG_COOKIE, SESSION_COOKIE, verifySessionToken } from "./session";
import { getSupabaseServerClient } from "./supabase";
import type { AuthContext, Membership } from "./types";
import type { Role } from "@/lib/domain/constants";

export interface SessionUser {
  id: string;
  email: string;
}

/** Resolves the signed-in user from the session (local JWT or Supabase). */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Read request cookies first: this marks every authenticated page as
  // dynamic, so nothing user-specific is ever prerendered at build time.
  const store = await cookies();
  const env = getEnv();
  if (env.authMode === "supabase") {
    const supabase = await getSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    return data.user ? { id: data.user.id, email: data.user.email ?? "" } : null;
  }
  const userId = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  const db = await getDb();
  const rows = await db.withUser({ userId }, (tx) =>
    tx.query<{ id: string; email: string }>("select id, email from public.users where id = $1", [userId]),
  );
  return rows[0] ?? null;
});

export async function listMemberships(user: SessionUser): Promise<Membership[]> {
  const db = await getDb();
  return db.withUser({ userId: user.id, email: user.email }, (tx) =>
    tx.query<Membership>(
      `select o.id as "orgId", o.name as "orgName", o.slug as "orgSlug", ur.role
         from public.user_roles ur join public.organizations o on o.id = ur.organization_id
        where ur.user_id = $1 order by o.created_at`,
      [user.id],
    ),
  );
}

/** Full request context, or null when signed out / without an organization. */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const memberships = await listMemberships(user);
  if (memberships.length === 0) return null;
  const store = await cookies();
  const preferred = store.get(ORG_COOKIE)?.value;
  const m = memberships.find((x) => x.orgId === preferred) ?? memberships[0];
  const db = await getDb();
  const profile = await db.withUser({ userId: user.id }, (tx) =>
    tx.query<{ full_name: string | null }>("select full_name from public.users where id = $1", [user.id]),
  );
  return {
    userId: user.id,
    email: user.email,
    fullName: profile[0]?.full_name ?? null,
    orgId: m.orgId,
    orgName: m.orgName,
    orgSlug: m.orgSlug,
    role: m.role as Role,
  };
});

/** For pages and actions: redirects when not signed in or not onboarded. */
export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (ctx) return ctx;
  const user = await getSessionUser();
  if (!user) redirect("/login");
  redirect("/onboarding");
}
