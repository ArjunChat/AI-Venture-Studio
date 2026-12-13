"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getEnv } from "@/lib/config/env";
import { attempt, type ActionState } from "@/lib/actions";
import { ORG_COOKIE, SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/auth/session";
import { getSupabaseServerClient } from "@/lib/auth/supabase";
import { safeRedirectPath } from "@/lib/security/redirect";
import { getSessionUser, listMemberships } from "@/lib/auth/current";
import { authenticateLocal, createOrganization, ensureProfile, registerLocalUser, signupAllowed } from "@/lib/services/accounts";
import { rateLimit } from "@/lib/security/rate-limit";
import { AppError, forbidden, unauthenticated, validationError } from "@/lib/errors";
import { formDataToObject, signInSchema, signUpSchema } from "@/lib/validation/schemas";
import { getDb } from "@/lib/db";
import { parse } from "@/lib/services/base";

const safeNext = safeRedirectPath;

/** This request's own origin (scheme + host), or null when it cannot be told. */
async function requestOrigin(): Promise<string | null> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host || !/^[a-z0-9.\-]+(:\d+)?$/i.test(host)) return null;
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto === "http" ? "http" : "https"}://${host}`;
}

async function clientKey(): Promise<string> {
  const h = await headers();
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "local").trim();
}

async function recordSignIn(userId: string, email: string) {
  // Best effort: record the sign-in in each organization's audit log.
  const memberships = await listMemberships({ id: userId, email });
  const db = await getDb();
  for (const m of memberships) {
    await db.withUser({ userId, email }, (tx) =>
      tx.query(
        `insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary) values ($1,$2,'user','user.signed_in','user',$2,'Signed in')`,
        [m.orgId, userId],
      ),
    );
  }
}

export async function signInAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formDataToObject(fd);
  const values = { email: raw.email };
  const limiter = rateLimit(`login:${await clientKey()}:${String(raw.email ?? "").toLowerCase()}`, 10, 15 * 60_000);
  if (!limiter.ok) return { error: `Too many sign-in attempts. Try again in ${Math.ceil(limiter.retryAfterSeconds / 60)} minute(s).`, values };
  let userId = "";
  let email = "";
  const result = await attempt(async () => {
    const parsed = signInSchema.safeParse(raw);
    if (!parsed.success) throw validationError("Enter your email and password.");
    const env = getEnv();
    if (env.authMode === "supabase") {
      const supabase = await getSupabaseServerClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email: parsed.data.email, password: parsed.data.password });
      if (error || !data.user) throw new AppError("Invalid email or password.", "unauthenticated", 401);
      userId = data.user.id;
      email = data.user.email ?? parsed.data.email;
      await ensureProfile({ id: userId, email });
    } else {
      const user = await authenticateLocal(parsed.data.email, parsed.data.password);
      if (!user) throw new AppError("Invalid email or password.", "unauthenticated", 401);
      (await cookies()).set(SESSION_COOKIE, await createSessionToken(user.id), sessionCookieOptions);
      userId = user.id;
      email = user.email;
    }
    await recordSignIn(userId, email);
  }, values);
  if (!result.ok) return result;
  redirect(safeNext(fd.get("next")));
}

export async function signUpAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formDataToObject(fd);
  const values = { fullName: raw.fullName, email: raw.email, organizationName: raw.organizationName };
  const limiter = rateLimit(`signup:${await clientKey()}`, 5, 60 * 60_000);
  if (!limiter.ok) return { error: "Too many sign-up attempts from this network. Try again later.", values };
  let needsConfirmation = false;
  const result = await attempt(async () => {
    const d = parse(signUpSchema, raw);
    if (!signupAllowed(d.email, getEnv())) throw forbidden("Sign-up is restricted on this VentureOS instance. Ask an owner to add you.");
    const orgName = typeof raw.organizationName === "string" ? raw.organizationName : "";
    const env = getEnv();
    if (env.authMode === "supabase") {
      const supabase = await getSupabaseServerClient();
      const origin = await requestOrigin();
      const { data, error } = await supabase.auth.signUp({
        email: d.email,
        password: d.password,
        // The confirmation link returns to /auth/callback (add it under Auth -> URL Configuration -> Redirect URLs).
        options: { data: { full_name: d.fullName }, ...(origin ? { emailRedirectTo: `${origin}/auth/callback?next=/onboarding` } : {}) },
      });
      if (error) throw validationError(error.message);
      if (!data.session) {
        needsConfirmation = true;
        return;
      }
      if (orgName) await createOrganization({ id: data.user!.id, email: d.email }, { name: orgName });
    } else {
      const user = await registerLocalUser(d);
      if (orgName) await createOrganization(user, { name: orgName });
      (await cookies()).set(SESSION_COOKIE, await createSessionToken(user.id), sessionCookieOptions);
    }
  }, values);
  if (!result.ok) return result;
  if (needsConfirmation) return { ok: true, message: "Check your email to confirm your account, then sign in." };
  redirect("/");
}

export async function signOutAction() {
  const env = getEnv();
  if (env.authMode === "supabase") {
    const supabase = await getSupabaseServerClient();
    await supabase.auth.signOut();
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  store.delete(ORG_COOKIE);
  redirect("/login");
}

export async function createOrganizationAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = formDataToObject(fd);
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const result = await attempt(async () => {
    const org = await createOrganization(user, { name: raw.name, slug: raw.slug });
    (await cookies()).set(ORG_COOKIE, org.id, { ...sessionCookieOptions });
  }, raw);
  if (!result.ok) return result;
  redirect("/");
}

export async function switchOrganizationAction(fd: FormData) {
  const user = await getSessionUser();
  if (!user) throw unauthenticated();
  const orgId = String(fd.get("orgId") ?? "");
  const memberships = await listMemberships(user);
  if (memberships.some((m) => m.orgId === orgId)) (await cookies()).set(ORG_COOKIE, orgId, sessionCookieOptions);
  redirect("/");
}
