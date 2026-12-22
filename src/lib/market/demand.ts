/**
 * Customer demand intelligence (pure, deterministic).
 *
 * Reads the sourced items behind a candidate and separates what people SAY
 * from what they DO:
 *
 *   complaint        someone describes the problem (online text)
 *   workaround       someone describes how they cope today
 *   buying_intent    someone says they pay, would pay, or is looking for a product
 *   spending_record  a published record of money spent (federal award, filing)
 *   regulatory       a rule or notice that creates an obligation
 *
 * The demand-evidence score climbs a ladder of evidence tiers. Mention counts
 * never add points; complaints only count from independent origins; without
 * human-verified evidence and recorded validation results the score cannot
 * reach "strong". Interviews, surveys, customers and willingness-to-pay
 * results are never invented: they come only from recorded experiments.
 */
import { connector } from "@/lib/discovery/connectors";

export type EvidenceKind = "complaint" | "workaround" | "buying_intent" | "spending_record" | "regulatory";
export const EVIDENCE_KIND_LABELS: Record<EvidenceKind, string> = {
  complaint: "Complaint (online text)",
  workaround: "Workaround described",
  buying_intent: "Buying intent stated",
  spending_record: "Published spending record",
  regulatory: "Regulatory obligation",
};

export interface DemandItem {
  id: string;
  connectorId: string;
  url: string;
  title: string;
  text: string;
  origin: string;
  publishedAt: string | null;
  quarantined?: boolean;
  simulated?: boolean;
  awardAmountUsd?: number | null;
}

export interface PricePoint { amountUsdPerYear: number; period: "month" | "year"; perSeat: boolean; text: string; url: string | null; kind: "competitor_price" | "wtp_statement" | "person_assumption" }

const COMPLAINT = /\b(frustrat\w*|annoy\w*|painful|pain point|hate|broken|nightmare|terrible|awful|struggl\w*|fed up|headache|waste\w* (hours|time|days)|takes (forever|hours|days|weeks))\b/i;
const WORKAROUND = /\b(spreadsheets?|excel|google sheets|by hand|manually|copy[- ]?(and[- ])?past\w*|workaround|we (currently )?use|in-house scripts?|outsourc\w*|hired (someone|a|an)|paper forms?|fax)\b/i;
const INTENT = /\b((would|will|happy to|willing to|ready to) pay|we pay|paying (for|\$\d)|pay(ing)? a (fortune|lot)|looking for (a|an) (tool|software|vendor|service|solution|app|platform)|recommend(ations?)? (for )?(a|an)? ?(tool|software|vendor|service)|switched to|evaluating (vendors|tools|options)|shopping for|budget for|subscription (costs?|fees?))\b/i;
const SWITCHING = /\b(switch(ing)? (costs?|from|away)|migrat\w*|locked[- ]in|lock-in|vendor lock|contract (ends|renewal|term)|export (our|the) data|re-?train\w*)\b/i;
const URGENCY = /\b(deadline|effective (date|on|january|february|march|april|may|june|july|august|september|october|november|december)|compliance date|urgent(ly)?|asap|immediately|right now|by (january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)|penalt(y|ies)|fined)\b/i;
const BUYER = /\b(owners?|office managers?|practice managers?|cfos?|controllers?|operations managers?|ops managers?|it (managers?|directors?)|procurement|purchasing (managers?|departments?)|head of [a-z]+|vp of [a-z]+|directors? of [a-z]+|billing managers?|administrators?)\b/gi;
const PROCESS = /\b(procurement|rfps?|request for proposals?|approval from|budget (approval|cycle)|free trial|pilot|demo|signed (a|the) contract|annual contract|purchase order|sole[- ]source)\b/i;
const SEVERITY = /\b(\d+\s*(hours?|days?|weeks?)|lost? (money|revenue|customers|\$)|costs? (us|me|them) |fined|penalt(y|ies)|can'?t (pay|operate|close|ship|get paid)|critical|urgent|blocking|blocker|late fees?|denied|denials?|withheld)\b/i;
const PRICE = /\$\s?(\d[\d,]*(?:\.\d+)?)\s?(k)?\s?(?:\/|per|a|an|each)\s?(user|seat|provider|member)?\s?(?:\/|per|a)?\s?(month|mo|year|yr|annum|annually|monthly)\b/gi;

export function splitSentences(t: string): string[] {
  return t.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/).map((s) => s.trim()).filter((s) => s.length >= 12 && s.length <= 600);
}

export function parsePricePoints(text: string, url: string | null, kind: PricePoint["kind"]): PricePoint[] {
  const out: PricePoint[] = [];
  for (const s of splitSentences(text)) {
    for (const m of s.matchAll(PRICE)) {
      const amount = Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) continue;
      const period = /^(month|mo|monthly)$/i.test(m[4]) ? "month" : "year";
      out.push({ amountUsdPerYear: Math.round(period === "month" ? amount * 12 : amount), period, perSeat: Boolean(m[3]), text: s.slice(0, 400), url, kind });
    }
  }
  return out;
}

export interface DemandEvidence { kind: EvidenceKind; text: string; url: string; origin: string; connectorId: string; publishedAt: string | null }

export interface DemandTier { key: string; label: string; met: boolean; points: number; basis: string }

export interface DemandIntelligence {
  frequency: { mentions: number; basis: string };
  severity: { origins: number; level: "none_observed" | "indicated" | "repeated"; quotes: DemandEvidence[] };
  workarounds: { origins: number; named: string[]; quotes: DemandEvidence[] };
  currentExpenditure: { federalAwardsUsd: number | null; pricePoints: PricePoint[]; basis: string };
  switchingCosts: { origins: number; quotes: DemandEvidence[]; basis: string };
  urgency: { origins: number; quotes: DemandEvidence[]; regulatoryDocuments: number | null };
  willingnessToPay: { statements: number; origins: number; quotes: DemandEvidence[]; validated: boolean; basis: string };
  alternatives: string[];
  buyerIdentity: { roles: { role: string; mentions: number }[]; basis: string };
  purchaseProcess: { quotes: DemandEvidence[]; basis: string };
  complaintVsIntent: { complaintOrigins: number; intentOrigins: number; spendingRecords: number; note: string };
  score: { points: number; max: number; band: "none" | "anecdotal" | "weak" | "emerging" | "moderate" | "strong"; tiers: DemandTier[]; caveat: string };
  evidence: DemandEvidence[];
}

export interface DemandInputs {
  items: DemandItem[];
  alternatives: string[];
  verifiedEvidence: number;
  /** Recorded validation results (experiments with an outcome entered by a person). */
  validation: { validated: number; invalidated: number; inconclusive: number };
  pricePoints: PricePoint[];
  regulatoryDocuments: number | null;
}

const ALT_NAMES = /\b(spreadsheets?|excel|google sheets|email|paper forms?|fax|phone calls?|quickbooks|zapier|in-house scripts?|manual process|outsourc\w*|consultants?|legacy (system|software))\b/gi;

export function analyseDemand(i: DemandInputs): DemandIntelligence {
  const items = i.items.filter((x) => !x.simulated && !x.quarantined);
  const ev: DemandEvidence[] = [];
  const by = (k: EvidenceKind) => ev.filter((e) => e.kind === k);
  const origins = (list: DemandEvidence[]) => new Set(list.map((e) => e.origin)).size;
  const severe: DemandEvidence[] = [], switching: DemandEvidence[] = [], urgent: DemandEvidence[] = [], process: DemandEvidence[] = [];
  const roles = new Map<string, number>();
  const alts = new Map<string, number>();
  let awards = 0, awardSeen = false;

  for (const it of items) {
    const st = connector(it.connectorId)?.sourceType;
    const mk = (kind: EvidenceKind, text: string): DemandEvidence => ({ kind, text: text.slice(0, 400), url: it.url, origin: it.origin, connectorId: it.connectorId, publishedAt: it.publishedAt });
    if (st === "federal_award" && typeof it.awardAmountUsd === "number" && it.awardAmountUsd > 0) { ev.push(mk("spending_record", `${it.title}`)); awards += it.awardAmountUsd; awardSeen = true; continue; }
    if (st === "company_filing") { ev.push(mk("spending_record", it.title)); continue; }
    if (st === "regulatory_document") { ev.push(mk("regulatory", it.title)); if (URGENCY.test(it.text)) urgent.push(mk("regulatory", it.title)); continue; }
    const seenKinds = new Set<EvidenceKind>();
    for (const s of splitSentences(`${it.title}. ${it.text}`)) {
      if (INTENT.test(s) && !seenKinds.has("buying_intent")) { ev.push(mk("buying_intent", s)); seenKinds.add("buying_intent"); }
      else if (WORKAROUND.test(s) && !seenKinds.has("workaround")) { ev.push(mk("workaround", s)); seenKinds.add("workaround"); }
      else if (COMPLAINT.test(s) && !seenKinds.has("complaint")) { ev.push(mk("complaint", s)); seenKinds.add("complaint"); }
      if (SEVERITY.test(s) && !severe.some((e) => e.origin === it.origin)) severe.push(mk("complaint", s));
      if (SWITCHING.test(s) && !switching.some((e) => e.origin === it.origin)) switching.push(mk("workaround", s));
      if (URGENCY.test(s) && !urgent.some((e) => e.origin === it.origin)) urgent.push(mk("complaint", s));
      if (PROCESS.test(s) && process.length < 5) process.push(mk("buying_intent", s));
      for (const r of s.match(BUYER) ?? []) { const k = r.toLowerCase().replace(/s$/, ""); roles.set(k, (roles.get(k) ?? 0) + 1); }
      for (const a of s.match(ALT_NAMES) ?? []) { const k = a.toLowerCase(); alts.set(k, (alts.get(k) ?? 0) + 1); }
    }
  }

  const complaints = by("complaint"), workarounds = by("workaround"), intent = by("buying_intent"), spending = by("spending_record");
  const intentOrigins = origins(intent), complaintOrigins = origins(complaints), workaroundOrigins = origins(workarounds), severeOrigins = new Set(severe.map((e) => e.origin)).size;
  const pricePoints = [...i.pricePoints, ...items.flatMap((it) => parsePricePoints(it.text, it.url, "wtp_statement"))].slice(0, 20);
  const validated = i.validation.validated > 0;

  const tiers: DemandTier[] = [
    { key: "mentions", label: "Mentions", met: items.length > 0, points: 0, basis: `${items.length} item(s) mention the theme. Mentions never count as demand.` },
    { key: "complaints", label: "Complaints from independent origins", met: complaintOrigins >= 2, points: complaintOrigins >= 2 ? 1 : 0, basis: `${complaintOrigins} independent origin(s) complain about it.` },
    { key: "severity", label: "Concrete cost, delay or blocker", met: severeOrigins >= 2, points: severeOrigins >= 2 ? 1 : 0, basis: `${severeOrigins} independent origin(s) state a concrete cost, delay or blocker.` },
    { key: "workarounds", label: "Workarounds in use", met: workaroundOrigins >= 2, points: workaroundOrigins >= 2 ? 1 : 0, basis: `${workaroundOrigins} independent origin(s) describe a workaround.` },
    { key: "intent", label: "Stated buying intent", met: intentOrigins >= 1, points: intentOrigins >= 2 ? 2 : intentOrigins === 1 ? 1 : 0, basis: `${intent.length} statement(s) of paying, wanting to pay or looking for a product, from ${intentOrigins} origin(s). Statements are not purchases.` },
    { key: "spending", label: "Spending evidence", met: spending.length > 0 || pricePoints.length > 0, points: spending.length > 0 || pricePoints.length > 0 ? 1 : 0, basis: `${spending.length} published spending record(s); ${pricePoints.length} price point(s) found.` },
    { key: "verified", label: "Evidence verified by a person", met: i.verifiedEvidence > 0, points: i.verifiedEvidence > 0 ? 1 : 0, basis: `${i.verifiedEvidence} evidence record(s) verified by a person.` },
    { key: "validation", label: "Validation result recorded", met: validated, points: validated ? 2 : 0, basis: validated ? `${i.validation.validated} experiment(s) validated by recorded results.` : `No validated experiment (${i.validation.invalidated} invalidated, ${i.validation.inconclusive} inconclusive).` },
  ];
  let points = tiers.reduce((a, t) => a + t.points, 0);
  // Without a person's verification and a validation result, online text alone cannot exceed "moderate".
  if (!validated || i.verifiedEvidence === 0) points = Math.min(points, 6);
  if (i.validation.invalidated > 0 && !validated) points = Math.min(points, 3);
  const band = points === 0 ? (items.length ? "anecdotal" : "none") : points <= 2 ? "weak" : points <= 4 ? "emerging" : points <= 6 ? "moderate" : "strong";

  return {
    frequency: { mentions: items.length, basis: "Items that mention the theme: a count of mentions, not demand." },
    severity: { origins: severeOrigins, level: severeOrigins >= 2 ? "repeated" : severeOrigins === 1 ? "indicated" : "none_observed", quotes: severe.slice(0, 5) },
    workarounds: { origins: workaroundOrigins, named: [...alts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 6), quotes: workarounds.slice(0, 5) },
    currentExpenditure: {
      federalAwardsUsd: awardSeen ? Math.round(awards) : null, pricePoints,
      basis: awardSeen || pricePoints.length ? "Published federal awards and price points found in sources. Neither is what the target customers spend in total." : "Unknown: no source shows what customers spend today.",
    },
    switchingCosts: { origins: new Set(switching.map((e) => e.origin)).size, quotes: switching.slice(0, 3), basis: switching.length ? "Statements about migrating, lock-in or contracts." : "Unknown: no source discusses switching." },
    urgency: { origins: new Set(urgent.map((e) => e.origin)).size, quotes: urgent.slice(0, 3), regulatoryDocuments: i.regulatoryDocuments },
    willingnessToPay: {
      statements: intent.length, origins: intentOrigins, quotes: intent.slice(0, 5), validated,
      basis: validated ? "A recorded experiment validated it." : intent.length ? "Stated in public text; not tested. Statements are not purchases." : "Unknown: no evidence of willingness to pay.",
    },
    alternatives: [...new Set([...i.alternatives, ...alts.keys()])].slice(0, 8),
    buyerIdentity: { roles: [...roles.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([role, mentions]) => ({ role, mentions })), basis: roles.size ? "Roles named in the sources near the problem; who signs is not confirmed." : "Unknown: no source names who buys." },
    purchaseProcess: { quotes: process, basis: process.length ? "Mentions of trials, procurement or contracts." : "Unknown: no source describes how this is bought." },
    complaintVsIntent: {
      complaintOrigins, intentOrigins, spendingRecords: spending.length,
      note: intentOrigins === 0 ? "Only complaints and workarounds: people describe the problem, nobody in the sources says they pay or want to buy." : `${intentOrigins} origin(s) state buying intent; still statements, not purchases.`,
    },
    score: { points, max: 9, band, tiers, caveat: "Ladder of evidence tiers. Mentions never count; reaching \"strong\" needs evidence verified by a person and a recorded validation result." },
    evidence: ev.slice(0, 40),
  };
}
