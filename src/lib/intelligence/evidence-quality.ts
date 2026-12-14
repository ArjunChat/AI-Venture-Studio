/**
 * Evidence classification (pure).
 *
 * Grades how much an item of evidence can carry, from its epistemic status
 * and sourcing — never from how convincing its text sounds:
 *
 *   strong       verified fact (checked against a cited source by a named person)
 *   moderate     unverified claim with a source URL
 *   weak         unverified claim without a source
 *   speculative  assumption or hypothesis
 *
 * Agents can never produce "verified" evidence: only a signed-in human can
 * verify (also enforced by the database). classifyAgentFinding downgrades
 * anything an agent labels as verified and anything unsourced.
 */
import type { EvidenceStatus } from "@/lib/domain/constants";

export type EvidenceGrade = "strong" | "moderate" | "weak" | "speculative";
export type AggregateGrade = EvidenceGrade | "none";

export interface EvidenceLike {
  status: EvidenceStatus | string;
  sourceUrl?: string | null;
}

export const GRADE_POINTS: Record<EvidenceGrade, number> = { strong: 3, moderate: 2, weak: 1, speculative: 0 };

export const GRADE_LABELS: Record<AggregateGrade, string> = {
  strong: "Strong (verified)",
  moderate: "Moderate (sourced, unverified)",
  weak: "Weak (unsourced claims)",
  speculative: "Speculative (assumptions only)",
  none: "No evidence",
};

export function isHttpUrl(v: unknown): v is string {
  if (typeof v !== "string") return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function classifyEvidence(e: EvidenceLike): EvidenceGrade {
  switch (e.status) {
    case "verified_fact":
      return isHttpUrl(e.sourceUrl) ? "strong" : "moderate";
    case "unverified_claim":
      return isHttpUrl(e.sourceUrl) ? "moderate" : "weak";
    default:
      return "speculative";
  }
}

export interface EvidenceAggregate {
  count: number;
  byGrade: Record<EvidenceGrade, number>;
  /** 0–1: mean grade points / 3. 0 when there is no evidence. */
  score: number;
  grade: AggregateGrade;
  verifiedCount: number;
}

export function aggregateEvidence(items: EvidenceLike[]): EvidenceAggregate {
  const byGrade: Record<EvidenceGrade, number> = { strong: 0, moderate: 0, weak: 0, speculative: 0 };
  let points = 0;
  for (const it of items) {
    const g = classifyEvidence(it);
    byGrade[g]++;
    points += GRADE_POINTS[g];
  }
  const count = items.length;
  const score = count ? points / (count * 3) : 0;
  return { count, byGrade, score, grade: gradeFromScore(count, score, byGrade), verifiedCount: byGrade.strong };
}

/** The overall grade is capped by what is actually present: no "strong" without a verified fact. */
function gradeFromScore(count: number, score: number, byGrade: Record<EvidenceGrade, number>): AggregateGrade {
  if (count === 0) return "none";
  if (byGrade.strong > 0 && score >= 0.67) return "strong";
  if (byGrade.strong + byGrade.moderate > 0 && score >= 0.4) return "moderate";
  if (byGrade.strong + byGrade.moderate + byGrade.weak > 0) return "weak";
  return "speculative";
}

// ---------------------------------------------------------------------------
// Agent findings
// ---------------------------------------------------------------------------
export type FindingKind = "fact" | "claim" | "assumption" | "hypothesis";

export interface AgentFinding {
  statement: string;
  /** What the agent says this is. Never trusted as-is. */
  kind: FindingKind | "verified_fact" | string;
  sourceUrl?: string | null;
  /** Short verbatim excerpt from the source supporting the statement. */
  quote?: string | null;
}

export interface ClassifiedFinding {
  statement: string;
  status: Exclude<EvidenceStatus, "verified_fact">;
  sourceUrl: string | null;
  quote: string | null;
  grade: EvidenceGrade;
  warnings: string[];
}

/**
 * Maps an agent's finding to the evidence status it may be stored with.
 * `retrievedUrls`, when given, is the set of documents the agent actually
 * retrieved in this run: a citation outside it is treated as unsourced
 * (guards against invented citations).
 */
export function classifyAgentFinding(f: AgentFinding, retrievedUrls?: Set<string>): ClassifiedFinding {
  const warnings: string[] = [];
  const statement = f.statement.trim();
  let sourceUrl = isHttpUrl(f.sourceUrl) ? f.sourceUrl : null;
  if (f.sourceUrl && !sourceUrl) warnings.push("Source is not a valid http(s) URL; treated as unsourced.");
  if (sourceUrl && retrievedUrls && !retrievedUrls.has(sourceUrl)) {
    warnings.push("Cited source was not among the documents retrieved in this run; treated as unsourced.");
    sourceUrl = null;
  }
  const quote = f.quote?.trim() || null;
  let status: ClassifiedFinding["status"];
  if (f.kind === "verified_fact") warnings.push("Agents cannot verify evidence; a named reviewer must. Downgraded.");
  if (f.kind === "hypothesis") status = "hypothesis";
  else if (f.kind === "assumption") status = "assumption";
  else if (sourceUrl) status = "unverified_claim";
  else {
    status = "assumption";
    warnings.push("Stated as fact without a usable source; recorded as an assumption.");
  }
  return { statement, status, sourceUrl, quote, grade: classifyEvidence({ status, sourceUrl }), warnings };
}
