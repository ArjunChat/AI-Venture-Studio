import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getOpportunity } from "@/lib/services/opportunities";
import { getScoreSheet } from "@/lib/services/scoring";
import { Callout, PageHeader } from "@/components/ui/misc";
import { saveScoresAction } from "../../actions";
import { ScoreForm } from "./score-form";

export const metadata: Metadata = { title: "Score opportunity" };

export default async function ScorePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  if (!can(ctx.role, "score.write")) redirect(`/opportunities/${id}?tab=scoring`);
  let opp;
  try {
    opp = await getOpportunity(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  if (opp.stage === "archived") redirect(`/opportunities/${id}?tab=scoring`);
  const sheet = await getScoreSheet(ctx, id);
  const existing = Object.fromEntries(sheet.scores.map((s) => [s.dimensionId, { score: s.score, confidence: s.confidence, rationale: s.rationale, evidenceIds: s.evidenceIds }]));
  const dims = sheet.dimensions.filter((d) => d.isActive);

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-3 text-xs text-ink-subtle">
        <Link href="/opportunities" className="hover:text-ink">Opportunity Pipeline</Link> / <Link href={`/opportunities/${id}`} className="hover:text-ink">{opp.title}</Link> / Score
      </div>
      <PageHeader eyebrow="Opportunity scoring" title={`Score: ${opp.title}`} description="Rate each dimension 1–10, where 10 is most favourable (e.g. Competition 10 = little competition). Weights are configured under Opportunity Scoring." />
      <Callout tone="warning" title="A score records judgement — it does not validate the opportunity" className="mb-5">
        Link evidence to each score. Scores supported only by claims, assumptions or nothing at all are flagged as evidence gaps.
      </Callout>
      <ScoreForm action={saveScoresAction.bind(null, id)} dimensions={dims} existing={existing} evidence={sheet.evidence} />
    </div>
  );
}
