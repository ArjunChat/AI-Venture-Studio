import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getEnv } from "@/lib/config/env";
import { getDb } from "@/lib/db";
import { getSessionUser, listMemberships, type SessionUser } from "@/lib/auth/current";
import { ORG_COOKIE, verifyApiToken } from "@/lib/auth/session";
import type { AuthContext } from "@/lib/auth/types";
import type { Role } from "@/lib/domain/constants";
import { AppError, forbidden, toAppError, unauthenticated } from "@/lib/errors";
import { rateLimit } from "@/lib/security/rate-limit";

/**
 * REST API plumbing for /api/v1.
 *
 * Authentication (either):
 *  - the browser session cookie (same as the web app). Mutations authenticated
 *    this way must be same-origin (Origin header check) to prevent CSRF.
 *  - `Authorization: Bearer <token>`: in local-auth mode a short-lived token
 *    from POST /api/v1/auth/token; in Supabase mode a Supabase access token.
 *
 * Organization: `X-Organization-Id` header, else the org cookie, else the
 * caller's first membership. Membership is always verified.
 * Every query then runs under RLS exactly as in the web app.
 */
export interface ApiContext {
  ctx: AuthContext;
  via: "cookie" | "bearer";
}

async function bearerUser(token: string): Promise<SessionUser | null> {
  const env = getEnv();
  if (env.authMode === "supabase") {
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
    const { data } = await client.auth.getUser(token);
    return data.user ? { id: data.user.id, email: data.user.email ?? "" } : null;
  }
  const userId = await verifyApiToken(token);
  if (!userId) return null;
  const db = await getDb();
  const rows = await db.withUser({ userId }, (tx) => tx.query<SessionUser>("select id, email from public.users where id = $1", [userId]));
  return rows[0] ?? null;
}

function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) throw forbidden("Cross-origin request rejected.");
  try {
    if (new URL(origin).host !== host) throw forbidden("Cross-origin request rejected.");
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw forbidden("Cross-origin request rejected.");
  }
}

export async function getApiContext(req: NextRequest): Promise<ApiContext> {
  const auth = req.headers.get("authorization");
  let user: SessionUser | null = null;
  let via: ApiContext["via"] = "cookie";
  if (auth?.toLowerCase().startsWith("bearer ")) {
    via = "bearer";
    user = await bearerUser(auth.slice(7).trim());
  } else {
    user = await getSessionUser();
    if (user && !["GET", "HEAD", "OPTIONS"].includes(req.method)) assertSameOrigin(req);
  }
  if (!user) throw unauthenticated();

  const limit = rateLimit(`api:${user.id}`, 300, 60_000);
  if (!limit.ok) throw new AppError(`Rate limit exceeded. Retry in ${limit.retryAfterSeconds}s.`, "rate_limited", 429);

  const memberships = await listMemberships(user);
  if (!memberships.length) throw forbidden("You are not a member of any organization.");
  const wanted = req.headers.get("x-organization-id") ?? req.cookies.get(ORG_COOKIE)?.value;
  const m = wanted ? memberships.find((x) => x.orgId === wanted) : memberships[0];
  if (!m) throw forbidden("You are not a member of that organization.");
  const db = await getDb();
  const profile = await db.withUser({ userId: user.id }, (tx) => tx.query<{ full_name: string | null }>("select full_name from public.users where id = $1", [user.id]));
  return {
    via,
    ctx: { userId: user.id, email: user.email, fullName: profile[0]?.full_name ?? null, orgId: m.orgId, orgName: m.orgName, orgSlug: m.orgSlug, role: m.role as Role },
  };
}

export function ok(data: unknown, status = 200) {
  return NextResponse.json({ data }, { status, headers: { "Cache-Control": "no-store" } });
}

export function fail(err: unknown) {
  const e = toAppError(err);
  if (e.code === "internal") console.error("[api] unexpected error:", err instanceof Error ? err.message : err);
  return NextResponse.json(
    { error: { code: e.code, message: e.message, ...(e.fieldErrors ? { fieldErrors: e.fieldErrors } : {}) } },
    { status: e.status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function readJson(req: NextRequest): Promise<unknown> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw new AppError("Content-Type must be application/json.", "validation", 415);
  const text = await req.text();
  if (text.length > 256 * 1024) throw new AppError("Request body too large.", "validation", 413);
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("Malformed JSON body.", "validation", 400);
  }
}

/** Wraps a route handler with auth + uniform error handling. */
export function handler<P = Record<string, string>>(fn: (req: NextRequest, api: ApiContext, params: P) => Promise<Response>) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      const api = await getApiContext(req);
      return await fn(req, api, await context.params);
    } catch (err) {
      return fail(err);
    }
  };
}

export { clientIp };
