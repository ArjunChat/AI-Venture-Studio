import { NextResponse, type NextRequest } from "next/server";
import { getEnv } from "@/lib/config/env";
import { authenticateLocal } from "@/lib/services/accounts";
import { API_TOKEN_TTL_SECONDS, createApiToken } from "@/lib/auth/session";
import { signInSchema } from "@/lib/validation/schemas";
import { rateLimit } from "@/lib/security/rate-limit";
import { AppError } from "@/lib/errors";
import { clientIp, fail, readJson } from "@/lib/api/http";

/**
 * Local-auth mode only: exchange email + password for a 1-hour bearer token
 * (for scripts and the Python agent runtime). In Supabase mode, use a
 * Supabase access token instead.
 */
export async function POST(req: NextRequest) {
  try {
    if (getEnv().authMode !== "local") throw new AppError("Use a Supabase access token in Supabase auth mode.", "validation", 400);
    const limit = rateLimit(`token:${clientIp(req)}`, 10, 15 * 60_000);
    if (!limit.ok) throw new AppError("Too many attempts. Try again later.", "rate_limited", 429);
    const parsed = signInSchema.safeParse(await readJson(req));
    if (!parsed.success) throw new AppError("email and password are required.", "validation", 422);
    const user = await authenticateLocal(parsed.data.email, parsed.data.password);
    if (!user) throw new AppError("Invalid email or password.", "unauthenticated", 401);
    return NextResponse.json(
      { data: { token: await createApiToken(user.id), tokenType: "Bearer", expiresIn: API_TOKEN_TTL_SECONDS } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return fail(err);
  }
}
