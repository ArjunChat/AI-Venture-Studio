/**
 * Stage E — competitive validation (pure). Extends the Stage D landscape with
 * the seven categories of alternative a customer actually chooses between,
 * merging what the sources name with what a person researched. Pricing and
 * capabilities are only ever copied from a source; everything else is
 * reported as unknown.
 */
import type { Assessment } from "@/lib/market/assessment";
import { COMPETITOR_CATEGORIES, COMPETITOR_CATEGORY_LABELS, type CompetitorCategory, type CompetitorEntry } from "./types";

export interface CompetitorCard {
  name: string;
  category: CompetitorCategory;
  origin: "recorded_by_person" | "named_in_sources";
  product: string | null;
  targetCustomer: string | null;
  pricing: { statement: string; sourceUrl: string | null } | null;
  positioning: string | null;
  distribution: string | null;
  strengths: string[];
  weaknesses: string[];
  complaints: { text: string; url: string | null }[];
  differentiation: string | null;
  sources: string[];
  unknown: string[];
  researchedAt: string | null;
}

export interface CompetitiveValidation {
  cards: CompetitorCard[];
  byCategory: { category: CompetitorCategory; label: string; count: number }[];
  missingCategories: CompetitorCategory[];
  intensity: { band: "low" | "moderate" | "high" | "unknown"; basis: string };
  differentiation: { opportunity: string; basis: string }[];
  note: string;
}

const MANUAL = /^(spreadsheets?|excel|google sheets|paper forms?|fax|phone calls?|email|manual process|by hand)$/i;
const OPEN_SOURCE = /\b(open[- ]source|github\.com|gitlab\.com|apache|mit licen[cs]e)\b/i;
const INTERNAL = /^(in-house scripts?|internal tools?|custom build|built in-house)$/i;

export function buildCompetitiveValidation(a: Assessment | null, entries: CompetitorEntry[], alternatives: string[]): CompetitiveValidation {
  const cards: CompetitorCard[] = [];
  const has = (n: string) => cards.some((c) => c.name.toLowerCase() === n.toLowerCase());
  for (const e of entries) {
    cards.push({
      name: e.name, category: e.category, origin: "recorded_by_person", product: e.product, targetCustomer: e.targetCustomer,
      pricing: e.pricing ? { statement: e.pricing, sourceUrl: e.pricingSourceUrl } : null, positioning: e.positioning, distribution: e.distribution,
      strengths: e.strengths, weaknesses: e.weaknesses, complaints: e.complaints.map((t) => ({ text: t, url: null })), differentiation: null, sources: e.sources,
      unknown: unknownsOf({ product: e.product, targetCustomer: e.targetCustomer, pricing: e.pricing, positioning: e.positioning, distribution: e.distribution, strengths: e.strengths.length, weaknesses: e.weaknesses.length }),
      researchedAt: e.researchedAt,
    });
  }
  for (const d of a?.landscape.direct ?? []) {
    if (has(d.name)) continue;
    const pricing = d.pricing[0] ?? null;
    cards.push({
      name: d.name, category: d.type === "direct" ? "direct" : "direct", origin: "named_in_sources", product: d.features.slice(0, 3).join("; ") || null, targetCustomer: d.segments.join(", ") || null,
      pricing: pricing ? { statement: pricing.statement, sourceUrl: pricing.url } : null, positioning: d.positioning[0] ?? null, distribution: d.distribution[0] ?? null,
      strengths: [], weaknesses: [], complaints: d.complaints.map((x) => ({ text: x.text, url: x.url })), differentiation: null,
      sources: [...new Set([pricing?.url, ...d.complaints.map((x) => x.url)].filter((u): u is string => Boolean(u)))],
      unknown: unknownsOf({ product: d.features.length ? "x" : null, targetCustomer: d.segments.length ? "x" : null, pricing: pricing?.statement ?? null, positioning: d.positioning[0] ?? null, distribution: d.distribution[0] ?? null, strengths: 0, weaknesses: 0 }),
      researchedAt: d.researchedAt,
    });
  }
  const named = [...(a?.landscape.indirect ?? []), ...(a?.landscape.substitutes ?? []), ...alternatives];
  for (const n of named) {
    if (!n || has(n)) continue;
    const category: CompetitorCategory = MANUAL.test(n) ? "manual_workflow" : INTERNAL.test(n) ? "internal_build" : OPEN_SOURCE.test(n) ? "open_source"
      : (a?.landscape.substitutes ?? []).includes(n) ? "substitute" : "indirect";
    cards.push({ name: n, category, origin: "named_in_sources", product: null, targetCustomer: null, pricing: null, positioning: null, distribution: null, strengths: [], weaknesses: [], complaints: [], differentiation: null, sources: [],
      unknown: ["product", "target customer", "pricing", "positioning", "distribution", "strengths", "weaknesses"], researchedAt: null });
  }
  const diff = (a?.landscape.differentiation ?? []).map((x) => ({ opportunity: x.opportunity, basis: x.basis }));
  for (const c of cards) {
    const w = c.weaknesses[0] ?? c.complaints[0]?.text ?? null;
    c.differentiation = w ? `Address: ${w.slice(0, 200)} (from ${c.weaknesses.length ? "recorded weaknesses" : "a sourced complaint"}; untested)` : null;
  }
  const byCategory = COMPETITOR_CATEGORIES.map((k) => ({ category: k, label: COMPETITOR_CATEGORY_LABELS[k], count: cards.filter((c) => c.category === k).length }));
  const direct = cards.filter((c) => c.category === "direct").length, researched = cards.filter((c) => c.origin === "recorded_by_person").length;
  const intensity: CompetitiveValidation["intensity"] = cards.length === 0 ? { band: "unknown", basis: "No alternative identified. That does not mean there is none." }
    : direct >= 5 ? { band: "high", basis: `${direct} direct competitors identified.` }
      : direct >= 2 ? { band: "moderate", basis: `${direct} direct competitors identified${researched ? `, ${researched} researched by a person` : ""}.` }
        : researched ? { band: "low", basis: `Few direct competitors among ${cards.length} alternatives researched. Manual workflows still compete for the budget.` }
          : { band: "unknown", basis: "Only names from the sources; no alternative has been researched. Visibility is not market structure." };
  return {
    cards, byCategory, missingCategories: byCategory.filter((b) => !b.count).map((b) => b.category), intensity, differentiation: diff,
    note: "Pricing and capabilities are copied from the cited source only. Anything not found is listed as unknown, never inferred.",
  };
}

function unknownsOf(x: Record<string, unknown>): string[] {
  const label: Record<string, string> = { product: "product", targetCustomer: "target customer", pricing: "pricing", positioning: "positioning", distribution: "distribution", strengths: "strengths", weaknesses: "weaknesses" };
  return Object.entries(x).filter(([, v]) => v == null || v === 0 || v === "").map(([k]) => label[k] ?? k);
}

/** A 1–5 score (5 = room to win) for the comparison matrix, or null when unknown. */
export function competitionScore(v: CompetitiveValidation): number | null {
  return ({ low: 4, moderate: 3, high: 2, unknown: null } as const)[v.intensity.band];
}
