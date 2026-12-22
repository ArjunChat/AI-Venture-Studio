/**
 * Competitive intelligence (pure, deterministic).
 *
 * Builds the competitive landscape of a candidate from what is recorded:
 *
 *   direct       organizations profiled as competitors, or named by filings
 *                and award records in the theme (role unconfirmed until a
 *                person profiles them)
 *   indirect     general-purpose software the sources say people use
 *   substitutes  non-software ways of coping (spreadsheets, paper, outsourcing)
 *
 * Pricing, features, segments, positioning, channels and complaints come
 * from competitor observations (each with a source and date) and from the
 * sourced items. A public company's revenue comes from its own SEC filings.
 *
 * Few visible competitors is NOT a sign of an attractive market: it usually
 * means the research has not been done. The landscape says which.
 */
import type { Provenance } from "./datasets";
import { parsePricePoints, splitSentences, type PricePoint } from "./demand";

export interface CompetitorObservation { aspect: string; statement: string; sourceUrl: string | null; observedAt: string; kind: "observed" | "analysis" }
export interface CompetitorRecord {
  name: string;
  profiled: boolean;
  website: string | null;
  lastResearchedAt: string | null;
  observations: CompetitorObservation[];
  sec: { cik: number; ticker: string; revenueUsd: number | null; fiscalYear: number | null; provenance: Provenance | null } | null;
}

export interface LandscapeItem { text: string; url: string; origin: string; publishedAt: string | null }

export interface CompetitiveInputs {
  competitors: CompetitorRecord[];
  alternatives: string[];
  segments: string[];
  underservedQuotes: { text: string; url: string }[];
  items: LandscapeItem[];
  signalTypes: string[];
}

const INDIRECT = /^(quickbooks|zapier|salesforce|hubspot|excel|google sheets|legacy (system|software)|email)$/i;
const SUBSTITUTE = /^(spreadsheets?|paper forms?|fax|phone calls?|manual process|outsourc\w*|consultants?|in-house scripts?)$/i;
const COMPLAINT = /\b(frustrat\w*|hate|broken|terrible|awful|too expensive|expensive|overpriced|too complex|complicated|bloated|slow|buggy|support (is|was) (bad|terrible|slow)|hard to (use|set up))\b/i;

export interface CompetitorView {
  name: string;
  type: "direct" | "direct_unconfirmed";
  pricing: { statement: string; url: string | null; observedAt: string }[];
  pricePoints: PricePoint[];
  features: string[];
  segments: string[];
  positioning: string[];
  distribution: string[];
  complaints: { text: string; url: string | null; date: string | null }[];
  publicRevenue: { revenueUsd: number; fiscalYear: number | null; provenance: Provenance | null } | null;
  researchedAt: string | null;
}

export interface CompetitiveLandscape {
  direct: CompetitorView[];
  indirect: string[];
  substitutes: string[];
  pricing: { comparable: number; lowUsdPerYear: number | null; highUsdPerYear: number | null; points: PricePoint[]; basis: string };
  underservedSegments: { segment: string; basis: string }[];
  differentiation: { opportunity: string; basis: string; evidence: { text: string; url: string | null }[] }[];
  visibility: { visible: number; profiled: number; publicCompanies: number; researched: boolean; note: string };
  researchDates: { newestObservation: string | null; oldestObservation: string | null };
}

const pick = (o: CompetitorObservation[], aspect: string) => o.filter((x) => x.aspect === aspect);

export function buildLandscape(i: CompetitiveInputs): CompetitiveLandscape {
  const direct: CompetitorView[] = i.competitors.map((c) => {
    const lower = c.name.toLowerCase();
    const mentioned = i.items.flatMap((it) => splitSentences(it.text).filter((s) => s.toLowerCase().includes(lower) && COMPLAINT.test(s)).map((s) => ({ text: s.slice(0, 300), url: it.url, date: it.publishedAt }))).slice(0, 3);
    const pricing = pick(c.observations, "pricing");
    return {
      name: c.name,
      type: c.profiled && c.observations.some((o) => o.kind === "observed") ? "direct" : "direct_unconfirmed",
      pricing: pricing.map((o) => ({ statement: o.statement, url: o.sourceUrl, observedAt: o.observedAt })),
      pricePoints: pricing.filter((o) => o.kind === "observed").flatMap((o) => parsePricePoints(o.statement, o.sourceUrl, "competitor_price")),
      features: pick(c.observations, "product").map((o) => o.statement).slice(0, 5),
      segments: pick(c.observations, "customers").map((o) => o.statement).slice(0, 3),
      positioning: pick(c.observations, "positioning").map((o) => o.statement).slice(0, 3),
      distribution: pick(c.observations, "channels").map((o) => o.statement).slice(0, 3),
      complaints: [...pick(c.observations, "complaint").map((o) => ({ text: o.statement, url: o.sourceUrl, date: o.observedAt })), ...mentioned].slice(0, 5),
      publicRevenue: c.sec?.revenueUsd != null ? { revenueUsd: c.sec.revenueUsd, fiscalYear: c.sec.fiscalYear, provenance: c.sec.provenance } : null,
      researchedAt: c.lastResearchedAt,
    };
  });

  const alts = [...new Set(i.alternatives.map((a) => a.toLowerCase()))];
  const indirect = alts.filter((a) => INDIRECT.test(a));
  const substitutes = alts.filter((a) => SUBSTITUTE.test(a) || (!INDIRECT.test(a)));

  const points = direct.flatMap((d) => d.pricePoints);
  const annual = points.filter((p) => !p.perSeat).map((p) => p.amountUsdPerYear).sort((a, b) => a - b);
  const pricing = {
    comparable: annual.length, lowUsdPerYear: annual[0] ?? null, highUsdPerYear: annual[annual.length - 1] ?? null, points,
    basis: annual.length ? `${annual.length} published account-level price point(s) from competitor observations${points.some((p) => p.perSeat) ? "; per-seat prices are listed but not compared" : ""}.` : "Unknown: no competitor price has been observed with a source.",
  };

  // Underserved segments: named by the sources, and not named in any competitor's customer observations.
  const covered = direct.flatMap((d) => d.segments).join(" ").toLowerCase();
  const underservedSegments = [
    ...i.segments.filter((s) => !covered.includes(s.toLowerCase())).slice(0, 3).map((s) => ({ segment: s, basis: direct.some((d) => d.segments.length) ? "Named in the sources; no profiled competitor lists it as a customer segment." : "Named in the sources; competitor segments have not been researched, so coverage is unknown." })),
    ...i.underservedQuotes.slice(0, 2).map((q) => ({ segment: `“${q.text.slice(0, 160)}”`, basis: `A source describes being underserved: ${q.url}` })),
  ];

  const allComplaints = direct.flatMap((d) => d.complaints);
  const differentiation: CompetitiveLandscape["differentiation"] = [];
  const add = (opportunity: string, basis: string, re: RegExp) => {
    const evidence = [...allComplaints.filter((c) => re.test(c.text)), ...i.items.flatMap((it) => splitSentences(it.text).filter((s) => re.test(s)).map((s) => ({ text: s.slice(0, 300), url: it.url })))].slice(0, 3);
    if (evidence.length) differentiation.push({ opportunity, basis, evidence: evidence.map((e) => ({ text: e.text, url: e.url })) });
  };
  add("Lower price or simpler packaging", "Sources say existing options are too expensive.", /\b(too expensive|expensive|overpriced|costly|pricey|can'?t afford)\b/i);
  add("Simpler product, faster setup", "Sources say existing options are too complex.", /\b(too complex|complicated|bloated|steep learning curve|hard to (use|set up|configure))\b/i);
  add("Built for a specific segment", "Sources say existing options are not built for them.", /\b(not built for|too small for|ignored by|no affordable)\b/i);
  add("Automate the manual step", "Sources describe manual work that existing tools leave.", /\b(manual(ly)?|by hand|spreadsheets?|copy[- ]?(and[- ])?past\w*|re-?enter\w*)\b/i);

  const profiled = direct.filter((d) => d.type === "direct").length;
  const publicCompanies = direct.filter((d) => d.publicRevenue).length;
  const researched = profiled > 0;
  const obsDates = i.competitors.flatMap((c) => c.observations.map((o) => o.observedAt)).sort();
  return {
    direct, indirect, substitutes, pricing, underservedSegments, differentiation,
    visibility: {
      visible: direct.length, profiled, publicCompanies, researched,
      note: !direct.length ? "No competitor is recorded. That means the market has not been mapped yet, not that it is empty."
        : !researched ? `${direct.length} organization(s) named by the sources; none has been profiled with sourced observations, so their role is unconfirmed.`
          : `${profiled} profiled competitor(s); a lower bound, not a market map.`,
    },
    researchDates: { newestObservation: obsDates[obsDates.length - 1] ?? null, oldestObservation: obsDates[0] ?? null },
  };
}
