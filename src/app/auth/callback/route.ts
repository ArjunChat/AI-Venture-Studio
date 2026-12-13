import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getEnv } from "@/lib/config/env";
import { getSupabaseServerClient } from "@/lib/auth/supabase";
import { ensureProfile } from "@/lib/services/accounts";
import { safeRedirectPath } from "@/lib/security/redirect";

/**
 * Supabase Auth email-link landing (sign-up confirmation, magic links).
 * Accepts either a PKCE `code` or a `token_hash` + `type`, establishes the
 * session cookie, makes sure the profile row exists, then redirects to a
 * same-site `next` path only. Errors never echo provider details.
 * Local-auth mode has no email links: the route just sends people to /login.
 */
const OTP_TYPES: EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeRedirectPath(url.searchParams.get("next"));
  const to = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  if (getEnv().authMode !== "supabase") return to("/login");

  const supabase = await getSupabaseServerClient();
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  let user: { id: string; email?: string } | null = null;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) user = data.user;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) user = data.user;
  }
  if (!user) return to("/login?error=link");
  await ensureProfile({ id: user.id, email: user.email ?? "" });
  return to(next);
}
