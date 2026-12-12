import { NextResponse } from "next/server";
import { getEnv } from "@/lib/config/env";
import { getDb } from "@/lib/db";

/** Liveness + database check. Unauthenticated; reveals no configuration values. */
export async function GET() {
  const env = getEnv();
  try {
    const db = await getDb();
    await db.exec("select 1");
    return NextResponse.json({ status: "ok", database: db.kind, authMode: env.authMode, time: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error", database: "unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
