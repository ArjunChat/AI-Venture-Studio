/**
 * Research providers (Phase 4).
 *
 *   SimulatedSearchProvider  SIMULATED fixture corpus (tests/demos only; never evidence)
 *   InternalEvidenceProvider evidence people already recorded in VentureOS (real, no network)
 *   SeedUrlProvider          URLs a person supplied; fetched by HttpPageRetriever (real web,
 *                            disabled unless an admin enables web retrieval for the organization)
 *   EXTERNAL_SEARCH_PROVIDERS descriptors for search APIs: not implemented, not activated —
 *                            they need explicit authorization (and may be paid)
 *
 * HttpPageRetriever honours robots.txt, a per-host minimum interval, a
 * timeout and a size cap; it only fetches public http(s) hosts (private,
 * loopback and link-local addresses are refused) and only text content.
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { FIXTURE_CORPUS, simulatedUrl } from "./fixtures";
import {
  SourceError, type PageRetriever, type ProviderAvailability, type ResearchQuery, type RetrievedPage, type RobotsDecision, type SearchHit, type SearchProvider,
} from "./types";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);

// ---------------------------------------------------------------------------
// Simulated (fixture) provider
// ---------------------------------------------------------------------------
export class SimulatedSearchProvider implements SearchProvider {
  readonly id = "simulated_fixture";
  readonly label = "Simulated research corpus (not real sources)";
  readonly kind = "simulated" as const;
  readonly simulated = true;
  readonly requiresNetwork = false;
  readonly paid = false;
  availability(): ProviderAvailability {
    return { available: true, reason: "SIMULATED: invented documents for testing; nothing was searched on the web" };
  }
  async search(q: ResearchQuery): Promise<SearchHit[]> {
    const want = new Set(tokens(`${q.segment} ${q.hypotheses.join(" ")}`));
    return FIXTURE_CORPUS
      .map((d) => ({ d, hits: [...new Set(d.tags.flatMap(tokens))].filter((t) => want.has(t)).length }))
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || a.d.slug.localeCompare(b.d.slug))
      .slice(0, q.maxSources)
      .map(({ d }) => ({ provider: this.id, kind: this.kind, simulated: true, url: simulatedUrl(d.slug), title: d.title, snippet: d.tags.join(", ") }));
  }
}

export class SimulatedRetriever implements PageRetriever {
  readonly id = "simulated_fixture";
  supports(hit: SearchHit) { return hit.simulated; }
  async retrieve(hit: SearchHit): Promise<RetrievedPage> {
    const d = FIXTURE_CORPUS.find((x) => simulatedUrl(x.slug) === hit.url);
    if (!d) throw new SourceError("Simulated document not found", hit.url, false);
    return { provider: this.id, kind: "simulated", simulated: true, url: hit.url, finalUrl: hit.url, httpStatus: 200, contentType: "text/html", body: d.html,
      retrievedAt: new Date(), robots: "not_applicable", bytes: Buffer.byteLength(d.html), sha256: sha256(d.html), hintTitle: hit.title };
  }
}

// ---------------------------------------------------------------------------
// Internal evidence provider (evidence people recorded; no network)
// ---------------------------------------------------------------------------
export interface InternalEvidenceItem { id: string; title: string; sourceUrl: string | null; text: string; status: string }

export class InternalEvidenceProvider implements SearchProvider {
  readonly id = "internal_evidence";
  readonly label = "VentureOS evidence library (recorded by people)";
  readonly kind = "internal" as const;
  readonly simulated = false;
  readonly requiresNetwork = false;
  readonly paid = false;
  constructor(private readonly items: InternalEvidenceItem[]) {}
  availability(): ProviderAvailability {
    return { available: true, reason: `${this.items.length} recorded evidence item(s) in this organization` };
  }
  async search(q: ResearchQuery): Promise<SearchHit[]> {
    const want = new Set(tokens(`${q.segment} ${q.hypotheses.join(" ")}`));
    return this.items
      .filter((i) => i.sourceUrl)
      .map((i) => ({ i, hits: [...new Set(tokens(`${i.title} ${i.text}`))].filter((t) => want.has(t)).length }))
      .filter((x) => x.hits >= 2)
      .sort((a, b) => b.hits - a.hits || a.i.id.localeCompare(b.i.id))
      .slice(0, q.maxSources)
      .map(({ i }) => ({ provider: this.id, kind: this.kind, simulated: false, url: i.sourceUrl!, title: i.title, snippet: i.text.slice(0, 300), evidenceId: i.id, evidenceStatus: i.status }));
  }
  /** The recorded text is the "page": nothing is fetched. */
  page(hit: SearchHit): RetrievedPage {
    const i = this.items.find((x) => x.id === hit.evidenceId);
    if (!i) throw new SourceError("Evidence item not found", hit.url, false);
    const body = `<title>${escapeHtml(i.title)}</title><p>${escapeHtml(i.text)}</p>`;
    return { provider: this.id, kind: "internal", simulated: false, url: hit.url, finalUrl: hit.url, httpStatus: null, contentType: "text/html", body,
      retrievedAt: new Date(), robots: "not_applicable", bytes: Buffer.byteLength(body), sha256: sha256(body), evidenceId: i.id, evidenceStatus: i.status, hintTitle: i.title };
  }
}

export class InternalRetriever implements PageRetriever {
  readonly id = "internal_evidence";
  constructor(private readonly provider: InternalEvidenceProvider) {}
  supports(hit: SearchHit) { return hit.kind === "internal"; }
  async retrieve(hit: SearchHit) { return this.provider.page(hit); }
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ---------------------------------------------------------------------------
// Seed URLs a person supplied (real web; fetched only when enabled)
// ---------------------------------------------------------------------------
export class SeedUrlProvider implements SearchProvider {
  readonly id = "seed_urls";
  readonly label = "URLs supplied by a person (fetched from the web)";
  readonly kind = "web" as const;
  readonly simulated = false;
  readonly requiresNetwork = true;
  readonly paid = false;
  constructor(private readonly enabled: boolean, private readonly reasonDisabled = "Web retrieval is off for this organization (an admin can enable it in Settings)") {}
  availability(): ProviderAvailability {
    return this.enabled ? { available: true, reason: "Fetches only the URLs a person listed, honouring robots.txt and rate limits" } : { available: false, reason: this.reasonDisabled };
  }
  async search(q: ResearchQuery): Promise<SearchHit[]> {
    if (!this.enabled) return [];
    return [...new Set(q.seedUrls)].filter(isPublicHttpUrlSyntax).slice(0, q.maxSources)
      .map((url) => ({ provider: this.id, kind: this.kind, simulated: false, url, title: new URL(url).hostname, snippet: "" }));
  }
}

/** Search APIs a future phase could use. Listed so the UI is honest about what is NOT active. */
export const EXTERNAL_SEARCH_PROVIDERS = [
  { id: "web_search_api", label: "Web search API", paid: true, status: "not_configured" as const, reason: "Not implemented or activated: needs explicit authorization, an API key and the provider's terms; may be paid." },
  { id: "live_model_analysis", label: "Model-based research analysis", paid: true, status: "not_configured" as const, reason: "Research runs use the rule-based analyzer. Model analysis exists only for agent missions, through the AI gateway, and is refused unless a model is configured and within the AI budget ($0 by default)." },
];

export function isPublicHttpUrlSyntax(u: string): boolean {
  try {
    const x = new URL(u);
    return (x.protocol === "https:" || x.protocol === "http:") && !x.username && !x.password && x.hostname.length > 0 && !x.hostname.endsWith(".invalid");
  } catch {
    return false;
  }
}

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateAddress(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------
interface RobotsGroup { agents: string[]; rules: { allow: boolean; path: string }[] }

export function parseRobots(txt: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let cur: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && cur) {
      lastWasAgent = false;
      if (key === "disallow" && val === "") continue; // empty Disallow allows everything
      cur.rules.push({ allow: key === "allow", path: val });
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

const ruleMatches = (rulePath: string, path: string) => {
  const anchored = rulePath.endsWith("$");
  const body = (anchored ? rulePath.slice(0, -1) : rulePath).split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`).test(path);
};

/** Longest matching rule wins; Allow wins ties. Our own token is preferred over "*". */
export function robotsAllows(txt: string, userAgentToken: string, path: string): boolean {
  const groups = parseRobots(txt);
  const token = userAgentToken.toLowerCase();
  const group = groups.find((g) => g.agents.some((a) => a !== "*" && token.includes(a))) ?? groups.find((g) => g.agents.includes("*"));
  if (!group) return true;
  let best: { allow: boolean; len: number } | null = null;
  for (const r of group.rules) {
    if (!ruleMatches(r.path, path)) continue;
    const len = r.path.length;
    if (!best || len > best.len || (len === best.len && r.allow)) best = { allow: r.allow, len };
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------------------
// HTTP retriever
// ---------------------------------------------------------------------------
export interface HttpRetrieverOptions {
  userAgent?: string;
  timeoutMs?: number;
  maxBytes?: number;
  /** Minimum interval between requests to the same host. */
  perHostIntervalMs?: number;
  /** TESTS ONLY: allow fetching loopback (a local test server). */
  allowPrivateHostsForTests?: boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export const RESEARCH_USER_AGENT = "VentureOS-Research/1.0 (respects robots.txt)";
const ROBOTS_TOKEN = "ventureos-research";

export class HttpPageRetriever implements PageRetriever {
  readonly id = "http";
  private readonly lastHit = new Map<string, number>();
  private readonly robotsCache = new Map<string, string | null>();
  private readonly o: Required<Omit<HttpRetrieverOptions, "fetchImpl">> & { fetchImpl: typeof fetch };
  constructor(opts: HttpRetrieverOptions = {}) {
    this.o = {
      userAgent: opts.userAgent ?? RESEARCH_USER_AGENT, timeoutMs: opts.timeoutMs ?? 10_000, maxBytes: opts.maxBytes ?? 1_000_000,
      perHostIntervalMs: opts.perHostIntervalMs ?? 2_000, allowPrivateHostsForTests: opts.allowPrivateHostsForTests === true && process.env.NODE_ENV === "test",
      fetchImpl: opts.fetchImpl ?? fetch, now: opts.now ?? Date.now, sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
    };
  }
  supports(hit: SearchHit) { return hit.kind === "web" && !hit.simulated; }

  private async assertPublicHost(u: URL) {
    if (this.o.allowPrivateHostsForTests) return;
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => { throw new SourceError("Host could not be resolved", u.href, true); })).map((a) => a.address);
    if (!addrs.length || addrs.some(isPrivateAddress)) throw new SourceError("Refused: the host resolves to a private or reserved address", u.href, false);
  }

  private async throttle(host: string) {
    const last = this.lastHit.get(host);
    const wait = last == null ? 0 : last + this.o.perHostIntervalMs - this.o.now();
    if (wait > 0) await this.o.sleep(wait);
    this.lastHit.set(host, this.o.now());
  }

  private async get(u: URL, signal?: AbortSignal): Promise<Response> {
    await this.assertPublicHost(u);
    await this.throttle(u.host);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.o.timeoutMs);
    const onAbort = () => ctl.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      return await this.o.fetchImpl(u, { headers: { "user-agent": this.o.userAgent, accept: "text/html,text/plain;q=0.9" }, redirect: "manual", signal: ctl.signal });
    } catch (e) {
      throw new SourceError(ctl.signal.aborted ? (signal?.aborted ? "Cancelled" : `Timed out after ${this.o.timeoutMs} ms`) : `Fetch failed: ${(e as Error).message}`, u.href, true);
    } finally {
      clearTimeout(t);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async robotsDecision(u: URL, signal?: AbortSignal): Promise<RobotsDecision> {
    const key = u.origin;
    if (!this.robotsCache.has(key)) {
      let txt: string | null = null;
      try {
        const r = await this.get(new URL("/robots.txt", u), signal);
        if (r.status >= 200 && r.status < 300) txt = (await r.text()).slice(0, 500_000);
        else if (r.status >= 500) txt = "User-agent: *\nDisallow: /"; // server error: treat as disallowed (conservative)
        else txt = ""; // 4xx: no robots.txt → allowed
      } catch (e) {
        if (e instanceof SourceError && !e.retryable) throw e;
        this.robotsCache.set(key, null);
        return "unavailable";
      }
      this.robotsCache.set(key, txt);
    }
    const txt = this.robotsCache.get(key);
    if (txt == null) return "unavailable";
    return robotsAllows(txt, ROBOTS_TOKEN, `${u.pathname}${u.search}`) ? "allowed" : "disallowed";
  }

  async retrieve(hit: SearchHit, signal?: AbortSignal): Promise<RetrievedPage> {
    if (!isPublicHttpUrlSyntax(hit.url)) throw new SourceError("Not a public http(s) URL", hit.url, false);
    let u = new URL(hit.url);
    for (let hop = 0; hop <= 3; hop++) {
      const robots = await this.robotsDecision(u, signal);
      if (robots === "disallowed") throw new SourceError("robots.txt disallows this page; not fetched", u.href, false);
      if (robots === "unavailable") throw new SourceError("robots.txt could not be checked; not fetched", u.href, true);
      const r = await this.get(u, signal);
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        u = new URL(r.headers.get("location")!, u);
        if (!isPublicHttpUrlSyntax(u.href)) throw new SourceError("Redirect to a non-public URL refused", u.href, false);
        continue;
      }
      if (r.status === 429 || r.status >= 500) throw new SourceError(`HTTP ${r.status}`, u.href, true);
      if (r.status < 200 || r.status >= 300) throw new SourceError(`HTTP ${r.status}`, u.href, false);
      const ct = (r.headers.get("content-type") ?? "").toLowerCase();
      if (!/^text\/(html|plain)|^application\/xhtml\+xml/.test(ct)) throw new SourceError(`Unsupported content type ${ct || "(none)"}`, u.href, false);
      const body = await readCapped(r, this.o.maxBytes);
      return { provider: this.id, kind: "web", simulated: false, url: hit.url, finalUrl: u.href, httpStatus: r.status, contentType: ct, body,
        retrievedAt: new Date(), robots: "allowed", bytes: Buffer.byteLength(body), sha256: sha256(body), hintTitle: hit.title };
    }
    throw new SourceError("Too many redirects", hit.url, false);
  }
}

async function readCapped(r: Response, max: number): Promise<string> {
  if (!r.body) return "";
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await reader.cancel(); break; }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
