import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { isPrivilegedSupabaseKey, publicSupabaseKey } from "@/lib/config/supabase-keys";

/**
 * Lightweight routing guard. Unauthenticated browser requests to app pages are
 * redirected to /login. In local-auth mode this only checks that a session
 * cookie exists; real verification (signature, expiry, membership, role)
 * happens server-side on every request. In Supabase mode the Supabase session
 * is refreshed here (the documented @supabase/ssr pattern).
 * API routes authenticate themselves and return 401.
 */
const PUBLIC_PATHS = ["/login", "/signup", "/api/", "/auth/"];

function redirectToLogin(request: NextRequest) {
  const url = request.nextUrl.clone();
  const { pathname } = request.nextUrl;
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = publicSupabaseKey({
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  // A privileged key here is refused outright (the server config check explains why).
  if (supabaseUrl && supabaseKey && !isPrivilegedSupabaseKey(supabaseKey)) {
    let response = NextResponse.next({ request });
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    });
    const { data } = await supabase.auth.getUser();
    if (!data.user && !isPublic) return redirectToLogin(request);
    return response;
  }

  if (isPublic) return NextResponse.next();
  if (!request.cookies.has("vos_session")) return redirectToLogin(request);
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
