import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getEnv } from "@/lib/config/env";

/**
 * Supabase server client (anon key + user cookies). Used only for Supabase
 * Auth; data access goes through the RLS-scoped Postgres connection.
 * The service-role key is never used by the web app.
 */
export async function getSupabaseServerClient() {
  const env = getEnv();
  const store = await cookies();
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Called from a Server Component: cookies are read-only there. Safe to ignore;
          // the proxy refreshes the session on the next request.
        }
      },
    },
  });
}
