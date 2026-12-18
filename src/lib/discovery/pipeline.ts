/**
 * Continuous discovery — ingestion primitives (pure): provenance,
 * deduplication, entity resolution, source reliability, opportunity
 * clustering and refresh. Built on the similarity measure the research
 * workflow already uses, so discovery and research agree on "same thing".
 */
import { keyTerms, similarity } from "@/lib/research/synthesis";
import { connector } from "./connectors";

export interface Provenance {
  connectorId: string;
  sourceUrl: string | null;
  /** When the source says the content was published, if it says. */
  publishedAt: string | null;
  fetchedAt: string;
  /** sha-like hash of the normalized content. */
  contentHash: string;
  simulated: boolean;
}

export interface DiscoveredItem {
  id: string;
  title: string;
  text: string;
  provenance: Provenance;
  entities?: string[];
}

/** Canonical URL for dedupe: lower-case host, no fragment, no tracking parameters, no trailing slash. */
export function canonicalUrl(u: string): string | null {
  try {
    const x = new URL(u);
    x.hash = "";
    x.hostname = x.hostname.toLowerCase().replace(/^www\./, "");
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|mc_)/i.test(k)) x.searchParams.delete(k);
    x.searchParams.sort();
    if (x.pathname.length > 1) x.pathname = x.pathname.replace(/\/+$/, "");
    const s = x.toString();
    return s.endsWith("/") ? s.slice(0, -1) : s;
  } catch {
    return null;
  }
}

export function normalizeText(t: string) {
  return t.toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "").trim();
}

/** Two FNV-1a 32-bit passes (as hex) of normalized text — stable, not a security hash. */
export function contentHash(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (const ch of normalizeText(text)) {
    const c = ch.codePointAt(0)!;
    a = Math.imul(a ^ c, 16777619) >>> 0;
    b = Math.imul(b ^ c, 2246822519) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

export const NEAR_DUPLICATE = 0.8;

/** Drops exact duplicates (same canonical URL or same content hash) and near-duplicates; keeps the earliest fetched. */
export function dedupe(items: DiscoveredItem[]): { kept: DiscoveredItem[]; dropped: { id: string; duplicateOf: string; reason: "url" | "content" | "near_duplicate" }[] } {
  const sorted = [...items].sort((a, b) => a.provenance.fetchedAt.localeCompare(b.provenance.fetchedAt) || a.id.localeCompare(b.id));
  const kept: DiscoveredItem[] = [];
  const dropped: { id: string; duplicateOf: string; reason: "url" | "content" | "near_duplicate" }[] = [];
  const byUrl = new Map<string, string>();
  const byHash = new Map<string, string>();
  for (const it of sorted) {
    const url = it.provenance.sourceUrl ? canonicalUrl(it.provenance.sourceUrl) : null;
    if (url && byUrl.has(url)) { dropped.push({ id: it.id, duplicateOf: byUrl.get(url)!, reason: "url" }); continue; }
    if (byHash.has(it.provenance.contentHash)) { dropped.push({ id: it.id, duplicateOf: byHash.get(it.provenance.contentHash)!, reason: "content" }); continue; }
    const near = kept.find((k) => similarity(`${k.title} ${k.text}`, `${it.title} ${it.text}`) >= NEAR_DUPLICATE);
    if (near) { dropped.push({ id: it.id, duplicateOf: near.id, reason: "near_duplicate" }); continue; }
    kept.push(it);
    if (url) byUrl.set(url, it.id);
    byHash.set(it.provenance.contentHash, it.id);
  }
  return { kept, dropped };
}

/** Entity resolution: groups name variants ("Acme Inc.", "ACME", "acme.com") under one canonical key. */
export function entityKey(name: string): string {
  return name.toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\.(com|io|ai|co|net|org|app)(\/.*)?$/, "")
    .replace(/[,.]/g, " ").replace(/\b(inc|llc|ltd|gmbh|corp|corporation|co|company|limited|plc|sa|ag)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim()
    // "Receipt Bot", "receipt-bot" and "ReceiptBot" are one entity.
    .replace(/ /g, "");
}

export function resolveEntities(names: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const n of names) {
    const k = entityKey(n);
    if (!k) continue;
    out.set(k, [...(out.get(k) ?? []), n]);
  }
  return out;
}

/**
 * Source reliability (0..1): the connector's baseline, adjusted by its track
 * record (share of its items people verified vs rejected), with a sourced-URL
 * bonus. Simulated sources are always 0.
 */
export function reliabilityScore(input: { connectorId: string; verified: number; rejected: number; total: number; sourcedShare: number }): number {
  const c = connector(input.connectorId);
  if (!c || c.kind === "simulated") return 0;
  const judged = input.verified + input.rejected;
  // Bayesian blend: the baseline counts as 5 judged items.
  const record = (c.baseReliability * 5 + input.verified) / (5 + judged);
  const score = record * 0.85 + Math.max(0, Math.min(1, input.sourcedShare)) * 0.15;
  return Math.round(Math.max(0, Math.min(1, score)) * 100) / 100;
}

export interface Cluster { id: string; label: string; itemIds: string[]; terms: string[]; sources: number }

export const CLUSTER_THRESHOLD = 0.35;

/** Greedy single-pass clustering of problem statements into candidate opportunities. Simulated items are excluded. */
export function clusterItems(items: DiscoveredItem[], threshold = CLUSTER_THRESHOLD): Cluster[] {
  const clusters: { seed: DiscoveredItem; items: DiscoveredItem[] }[] = [];
  for (const it of items.filter((i) => !i.provenance.simulated)) {
    const text = `${it.title} ${it.text}`;
    let best: (typeof clusters)[number] | null = null;
    let bestSim = threshold;
    for (const c of clusters) {
      const s = similarity(`${c.seed.title} ${c.seed.text}`, text);
      if (s >= bestSim) { best = c; bestSim = s; }
    }
    if (best) best.items.push(it);
    else clusters.push({ seed: it, items: [it] });
  }
  return clusters.map((c, i) => {
    const freq = new Map<string, number>();
    for (const it of c.items) for (const t of keyTerms(`${it.title} ${it.text}`)) freq.set(t, (freq.get(t) ?? 0) + 1);
    const terms = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([t]) => t);
    return { id: `cluster-${i + 1}`, label: c.seed.title, itemIds: c.items.map((x) => x.id), terms, sources: new Set(c.items.map((x) => x.provenance.connectorId + (x.provenance.sourceUrl ?? ""))).size };
  }).sort((a, b) => b.itemIds.length - a.itemIds.length || a.id.localeCompare(b.id));
}

/** Items whose last fetch is older than the job's staleness window. */
export function needsRefresh(items: Pick<DiscoveredItem, "id" | "provenance">[], staleAfterDays: number, now = new Date()): string[] {
  const cutoff = now.getTime() - staleAfterDays * 86_400_000;
  return items.filter((i) => new Date(i.provenance.fetchedAt).getTime() < cutoff).map((i) => i.id);
}
