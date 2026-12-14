/**
 * Content extraction, rule-based analysis and evidence validation (pure).
 *
 * The analyzer is deterministic keyword/cue matching over verbatim sentences.
 * It never paraphrases into new facts: every finding's statement IS the
 * source sentence (trimmed) and carries it as the quote. It labels findings
 * as claims at most; only a signed-in person can verify evidence.
 */
import { classifyAgentFinding } from "@/lib/intelligence/evidence-quality";
import { dimensionCategory, type ContentExtractor, type EvidenceValidator, type ExtractedDocument, type RawFinding, type ResearchAnalyzer, type ResearchDimension, type ResearchQuery, type RetrievedPage, type Stance, type ValidatedFinding } from "./types";
import { tokens } from "./providers";

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
const decode = (s: string) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+|#39);/gi, (m, e: string) => {
  if (ENTITIES[e.toLowerCase()]) return ENTITIES[e.toLowerCase()];
  if (e.startsWith("#x")) return String.fromCodePoint(parseInt(e.slice(2), 16));
  if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
  return m;
});

export class HtmlExtractor implements ContentExtractor {
  readonly id = "html_text";
  extract(page: RetrievedPage): ExtractedDocument {
    const html = page.body;
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    const isHtml = /html|xhtml/.test(page.contentType ?? "") || /<\w+[^>]*>/.test(html);
    let text = html;
    if (isHtml) {
      text = html
        .replace(/<(script|style|noscript|template|svg|head|nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, " ")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<\/(p|div|li|h[1-6]|tr|br|article|section)>|<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, " ");
      text = decode(text);
    }
    text = text.replace(/[ \t\f\v\r]+/g, " ").replace(/\n\s*/g, "\n").trim().slice(0, 200_000);
    const passages = text.split(/\n+/).flatMap((p) => p.split(/(?<=[.!?])\s+(?=[A-Z0-9"'])/)).map((s) => s.trim()).filter((s) => s.length >= 25 && s.length <= 600);
    const title = (titleMatch ? decode(titleMatch[1]).replace(/\s+/g, " ").trim() : "") || page.hintTitle || page.finalUrl;
    return { page, title: title.slice(0, 300), text, passages: passages.slice(0, 2000) };
  }
}

// ---------------------------------------------------------------------------
// Rule-based analysis
// ---------------------------------------------------------------------------
const CUES: { dimension: ResearchDimension; re: RegExp; cue: string }[] = [
  { dimension: "recurring_problem", re: /\b(every (day|week|month|evening|morning)|each (week|month)|daily|weekly|monthly|again and again|constantly|always)\b/i, cue: "recurrence" },
  { dimension: "workflow_inefficiency", re: /\b(manual(ly)?|by hand|spreadsheet|copy(ing)? and past|re-?enter|paperwork|hours|waste|error-prone|tedious)\b/i, cue: "manual work" },
  { dimension: "inefficient_solution", re: /\b(slow|clunky|limited|does not|doesn't|can't|cannot|could not|not built for|missing|lacks?|buggy|outdated)\b/i, cue: "solution gap" },
  { dimension: "pricing_gap", re: /(\$\s?\d|€\s?\d|£\s?\d|\bper (month|user|seat|year|shipment|client)\b|\/mo\b|\bpricing\b|\btoo expensive\b|\bcosts?\b|\bcharge[sd]?\b|\bwould pay\b)/i, cue: "pricing" },
  { dimension: "regulatory_or_tech_change", re: /\b(regulation|regulatory|rules?|requirement|compliance|law|mandate|deadline|privacy|declaration)\b/i, cue: "regulatory" },
  { dimension: "emerging_need", re: /\b(growing|increasing|rising|emerging|more and more|new demand|demand for|trend)\b/i, cue: "trend" },
  { dimension: "underserved_segment", re: /\b(small (ones|clients|businesses|practices|importers)|not built for|nobody (serves|caters)|ignored by|too small for)\b/i, cue: "underserved" },
  { dimension: "automation_opportunity", re: /\b(automat\w*|reminders?|follow-?ups?|turn[s]? .{0,30} into|collects?|template)\b/i, cue: "automatable" },
];
const PAIN = /\b(frustrat\w*|annoy\w*|hate|worst|struggl\w*|pain|problem|waste|complain\w*|delay\w*|mistakes?|cost (us|our)|lose|losing|not ready|too expensive|chasing)\b/i;
const SATISFIED = /\b(works? (well|fine)|happy with|satisfied|no (real )?problem|solved (their|our|my)|good enough|not worth)\b/i;
const COMPETITOR_CUE = /\b(?:switched from|alternative to|instead of|tried|using|moved from|compared to)\s+([A-Z][A-Za-z0-9]+(?:\s[A-Z][A-Za-z0-9]+)?)/g;
const PRODUCT_WORD = /\b([A-Z][a-z]+[A-Z][A-Za-z]+)\b/g; // CamelCase product names (e.g. LedgerLoop)

const overlap = (a: string[], b: Set<string>) => a.filter((t) => b.has(t)).length;

export class RuleBasedAnalyzer implements ResearchAnalyzer {
  readonly id = "rule_based_cues";
  readonly kind = "rule_based" as const;
  analyze(doc: ExtractedDocument, q: ResearchQuery): RawFinding[] {
    const segmentTerms = new Set(tokens(q.segment));
    const hyp = q.hypotheses.map((h) => new Set(tokens(h)));
    const known = q.knownCompetitors.map((c) => c.trim()).filter(Boolean);
    const wanted = new Set(q.dimensions);
    const out: RawFinding[] = [];
    const seen = new Set<string>();
    for (const sentence of doc.passages) {
      const norm = sentence.toLowerCase().replace(/\s+/g, " ");
      if (seen.has(norm)) continue;
      const matched = CUES.filter((c) => c.re.test(sentence));
      const pain = PAIN.test(sentence);
      const satisfied = SATISFIED.test(sentence);
      const mentions = competitorMentions(sentence, known);
      if (!matched.length && !pain && !satisfied && !mentions.length) continue;
      let dimension: ResearchDimension | undefined = matched.map((m) => m.dimension).find((d) => wanted.has(d));
      if (!dimension && mentions.length && (pain || matched.some((m) => m.dimension === "inefficient_solution"))) dimension = "competitor_weakness";
      if (!dimension && pain && wanted.has("recurring_problem")) dimension = "recurring_problem";
      if (!dimension && satisfied) dimension = wanted.has("recurring_problem") ? "recurring_problem" : q.dimensions[0];
      if (!dimension || !wanted.has(dimension)) {
        if (mentions.length && wanted.has("competitor_weakness")) dimension = "competitor_weakness";
        else continue;
      }
      const words = tokens(sentence);
      const hIdx = bestHypothesis(words, hyp);
      const relevant = overlap(words, segmentTerms) > 0 || hIdx != null || mentions.length > 0 || doc.page.kind === "internal";
      if (!relevant && !(pain || satisfied)) continue;
      const stance: Stance = satisfied && !pain ? "contradicting" : pain || matched.length ? "supporting" : "neutral";
      seen.add(norm);
      out.push({
        statement: sentence, quote: sentence.slice(0, 1000), sourceUrl: doc.page.finalUrl, sourceTitle: doc.title,
        dimension, category: dimension === "competitor_weakness" && /\$|pric|cost/i.test(sentence) ? "pricing" : dimensionCategory(dimension),
        stance, kind: "claim", hypothesisIndex: hIdx, competitorMentions: mentions,
        cues: [...matched.map((m) => m.cue), ...(pain ? ["pain"] : []), ...(satisfied ? ["satisfied"] : [])],
      });
      if (out.length >= 60) break;
    }
    return out;
  }
}

function bestHypothesis(words: string[], hyp: Set<string>[]): number | null {
  let best: number | null = null;
  let bestN = 1; // need at least 2 shared terms
  hyp.forEach((h, i) => { const n = overlap(words, h); if (n > bestN) { best = i; bestN = n; } });
  return best;
}

export function competitorMentions(sentence: string, known: string[]): string[] {
  const out = new Set<string>();
  for (const k of known) if (k.length >= 3 && new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(sentence)) out.add(k);
  for (const m of sentence.matchAll(COMPETITOR_CUE)) if (!/^(The|A|An|It|We|Our|My|This|That)$/.test(m[1])) out.add(m[1].trim());
  for (const m of sentence.matchAll(PRODUCT_WORD)) out.add(m[1]);
  return [...out].slice(0, 5);
}

// ---------------------------------------------------------------------------
// Evidence validation
// ---------------------------------------------------------------------------
const FIGURE = /\$\s?\d|\d[\d,.]*\s?(%|percent|million|billion|bn\b|m\b|k\b)/i;

/**
 * Decides what each finding may be stored as. Rules:
 *  - The quote must appear verbatim in the extracted document (no invented quotes).
 *  - The source must be among the documents retrieved in this run.
 *  - Nothing is ever stored as verified; "fact" is downgraded to "claim".
 *  - Figures without a retrieved source are rejected.
 *  - Simulated sources are labelled and their findings can never become evidence.
 *  - Confidence is at most "medium" (a single sentence from a single source).
 */
export class RuleBasedEvidenceValidator implements EvidenceValidator {
  readonly id = "provenance_rules";
  validate(raw: RawFinding[], doc: ExtractedDocument, retrievedUrls: ReadonlySet<string>) {
    const accepted: ValidatedFinding[] = [];
    const rejected: { statement: string; reason: string }[] = [];
    const haystack = doc.text.replace(/\s+/g, " ");
    for (const f of raw) {
      if (!haystack.includes(f.quote.replace(/\s+/g, " "))) { rejected.push({ statement: f.statement, reason: "Quote not found verbatim in the retrieved document" }); continue; }
      const c = classifyAgentFinding({ statement: f.statement, kind: f.kind === "fact" ? "verified_fact" : f.kind, sourceUrl: f.sourceUrl, quote: f.quote }, new Set(retrievedUrls));
      if (FIGURE.test(f.statement) && !c.sourceUrl) { rejected.push({ statement: f.statement, reason: "Contains a figure without a source retrieved in this run" }); continue; }
      const simulated = doc.page.simulated;
      const limitations = [
        "Single sentence from a single source; context may change its meaning",
        "Classified by rule-based keyword cues, not by a person",
        ...(simulated ? ["SIMULATED source: invented for testing, not evidence"] : []),
        ...(doc.page.kind === "internal" ? ["Re-uses evidence already recorded in VentureOS"] : []),
        ...(f.stance === "neutral" ? ["Stance towards the hypotheses is unclear"] : []),
        ...c.warnings,
      ];
      const terms = tokens(f.statement).length;
      accepted.push({
        statement: f.statement, quote: f.quote, sourceUrl: c.sourceUrl ?? f.sourceUrl, sourceTitle: f.sourceTitle, dimension: f.dimension, category: f.category,
        stance: f.stance, hypothesisIndex: f.hypothesisIndex, competitorMentions: f.competitorMentions, cues: f.cues,
        classification: c.status === "unverified_claim" ? "claim" : c.status,
        confidence: simulated || c.status !== "unverified_claim" || terms < 6 || f.stance === "neutral" ? "low" : "medium",
        simulated, provider: doc.page.provider, collectedAt: doc.page.retrievedAt, limitations,
        evidenceId: doc.page.evidenceId ?? null,
      });
    }
    return { accepted, rejected };
  }
}
