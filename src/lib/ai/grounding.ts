/**
 * Evidence grounding (pure).
 *
 * The model receives an evidence index — the records it may cite, each with a
 * stable reference like "evidence:<uuid>" or "finding:<uuid>". Every claim it
 * returns is typed:
 *
 *   evidence_backed   must cite at least one reference from the index
 *   assumption        stated as an assumption, needs no citation
 *   hypothesis        stated as something to test
 *   unverified_claim  asserted without support
 *
 * Grounding never trusts the model's typing. A claim typed evidence_backed
 * whose citations are missing, unknown, or point only at simulated material
 * is DOWNGRADED to unverified_claim, and the invalid citations are reported.
 * Factual-looking statements the model did not ground (market sizes, interview
 * results, validation results) are flagged. Nothing here can mark anything
 * as verified: only a person can.
 */
import { z } from "zod";

export const CLAIM_KINDS = ["evidence_backed", "assumption", "hypothesis", "unverified_claim"] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

export const claimSchema = z.object({
  statement: z.string().min(3).max(1000),
  kind: z.enum(CLAIM_KINDS),
  evidenceRefs: z.array(z.string().max(80)).max(20).default([]),
  confidence: z.number().min(0).max(1),
});
export type Claim = z.infer<typeof claimSchema>;

export interface EvidenceItem {
  ref: string;
  kind: "evidence" | "finding";
  title: string;
  /** Epistemic status from the record (verified_fact, unverified_claim, assumption, hypothesis, claim). */
  status: string;
  sourced: boolean;
  simulated: boolean;
}

export interface GroundedClaim extends Claim {
  /** The kind the model gave, when grounding changed it. */
  modelKind: ClaimKind;
  validRefs: string[];
  invalidRefs: string[];
  notes: string[];
}

export interface GroundingReport {
  claims: GroundedClaim[];
  invalidCitations: string[];
  downgraded: number;
  /** Claims citing simulated material (never evidence). */
  simulatedCitations: number;
  flagged: string[];
}

export const REF_PATTERN = /^(evidence|finding):[0-9a-f-]{36}$/i;

// Statements that read as facts about the market, customers or validation.
const FACTUAL = [
  { re: /\$\s?\d|\b\d+(\.\d+)?\s?(billion|million|bn|m|k)\b|\b(tam|sam|som|market size)\b/i, what: "market size or money figure" },
  { re: /\b(interview(ed|s)?|surveyed|survey (showed|found)|customers? (said|told|reported)|respondents?)\b/i, what: "interview or survey result" },
  { re: /\b(validated|proved|confirmed|demonstrated)\b/i, what: "validation result" },
  { re: /\b\d{1,3}(\.\d+)?\s?%/, what: "percentage" },
];

export function groundClaims(claims: Claim[], index: EvidenceItem[]): GroundingReport {
  const byRef = new Map(index.map((e) => [e.ref.toLowerCase(), e]));
  const invalid = new Set<string>();
  const flagged: string[] = [];
  let downgraded = 0;
  let simulatedCitations = 0;

  const out = claims.map((c): GroundedClaim => {
    const notes: string[] = [];
    const validRefs: string[] = [];
    const invalidRefs: string[] = [];
    for (const r of c.evidenceRefs) {
      const item = REF_PATTERN.test(r) ? byRef.get(r.toLowerCase()) : undefined;
      if (!item) { invalidRefs.push(r); invalid.add(r); continue; }
      if (item.simulated) { simulatedCitations++; notes.push(`${r} is simulated research and is not evidence`); continue; }
      validRefs.push(item.ref);
    }
    if (invalidRefs.length) notes.push(`Unknown citation(s): ${invalidRefs.join(", ")}`);
    let kind = c.kind;
    if (kind === "evidence_backed" && validRefs.length === 0) {
      kind = "unverified_claim";
      downgraded++;
      notes.push("Typed evidence-backed without a valid citation: downgraded to unverified claim");
    }
    if (kind === "evidence_backed" && validRefs.every((r) => byRef.get(r.toLowerCase())?.status !== "verified_fact")) {
      notes.push("Rests only on unverified records");
    }
    if (kind !== "assumption" && kind !== "hypothesis") {
      for (const f of FACTUAL) {
        if (f.re.test(c.statement) && kind !== "evidence_backed") {
          flagged.push(`"${c.statement.slice(0, 120)}" states a ${f.what} without evidence`);
          notes.push(`States a ${f.what} without evidence`);
          break;
        }
      }
    }
    // Confidence above what the support allows is capped.
    const cap = kind === "evidence_backed" ? 1 : kind === "unverified_claim" ? 0.4 : 0.6;
    const confidence = Math.min(c.confidence, cap);
    if (confidence < c.confidence) notes.push(`Confidence capped at ${cap} for a ${kind.replace("_", " ")}`);
    return { ...c, kind, modelKind: c.kind, confidence, validRefs, invalidRefs, notes };
  });

  return { claims: out, invalidCitations: [...invalid], downgraded, simulatedCitations, flagged };
}

/** Reference strings in free text (recommendation reasoning, etc.) that are not in the index. */
export function unknownRefs(refs: string[], index: EvidenceItem[]): string[] {
  const known = new Set(index.map((e) => e.ref.toLowerCase()));
  return refs.filter((r) => !known.has(r.toLowerCase()));
}
