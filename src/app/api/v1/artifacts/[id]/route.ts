import { NextResponse } from "next/server";
import { handler } from "@/lib/api/http";
import { getArtifact } from "@/lib/services/venture-execution";

/** Downloads one implementation artifact as plain text (never rendered as HTML or executed). */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => {
  const a = await getArtifact(ctx, id);
  const name = a.path.split("/").pop()!.replace(/[^A-Za-z0-9._-]/g, "_");
  return new NextResponse(a.content, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      "X-Artifact-Sha256": a.sha256,
    },
  });
});
