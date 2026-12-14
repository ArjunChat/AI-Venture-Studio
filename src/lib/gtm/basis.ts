/**
 * What a GTM statement rests on. Every customer finding, strategy section and
 * financial input carries one, so the UI can show research-backed findings
 * apart from assumptions and hypotheses.
 *
 * "research_backed" needs at least one source (an https URL or the id of a
 * recorded evidence item). Without one it is downgraded to "assumption":
 * nothing becomes research-backed by being labelled so.
 */
import { isHttpUrl } from "@/lib/intelligence/evidence-quality";

export const BASES = [
  { value: "research_backed", label: "Research-backed", tone: "green" },
  { value: "assumption", label: "Assumption", tone: "amber" },
  { value: "hypothesis", label: "Hypothesis (to test)", tone: "blue" },
] as const;
export type Basis = (typeof BASES)[number]["value"];

export function isBasis(v: unknown): v is Basis {
  return typeof v === "string" && BASES.some((b) => b.value === v);
}

export function basisLabel(v: string | null | undefined): string {
  return BASES.find((b) => b.value === v)?.label ?? "Assumption";
}

export interface Sourced {
  basis: Basis;
  /** https URLs or evidence ids. */
  sources?: string[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Keeps only usable sources: https/http URLs and evidence ids. */
export function cleanSources(sources: readonly string[] | undefined): string[] {
  return [...new Set((sources ?? []).map((s) => s.trim()).filter((s) => isHttpUrl(s) || UUID.test(s)))];
}

/** Normalises a basis: research-backed without a usable source becomes an assumption. */
export function normalizeBasis<T extends Sourced>(item: T): T & { downgraded: boolean } {
  const sources = cleanSources(item.sources);
  if (item.basis === "research_backed" && sources.length === 0) return { ...item, basis: "assumption", sources, downgraded: true };
  return { ...item, sources, downgraded: false };
}

export interface BasisSummary {
  total: number;
  researchBacked: number;
  assumptions: number;
  hypotheses: number;
  /** Share of items that are research-backed, 0..1; null when there are no items. */
  researchBackedShare: number | null;
}

export function summarizeBasis(items: readonly Sourced[]): BasisSummary {
  const n = items.map((i) => normalizeBasis(i).basis);
  const researchBacked = n.filter((b) => b === "research_backed").length;
  return {
    total: n.length,
    researchBacked,
    assumptions: n.filter((b) => b === "assumption").length,
    hypotheses: n.filter((b) => b === "hypothesis").length,
    researchBackedShare: n.length ? researchBacked / n.length : null,
  };
}
