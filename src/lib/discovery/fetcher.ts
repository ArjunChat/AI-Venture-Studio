/**
 * Public-source fetcher for discovery connectors (server only; used by the
 * background worker and the live smoke script, never by a web request).
 *
 * Every request:
 *   - is https (http only for listed feeds/pages), with no credentials in the URL
 *   - goes only to the connector's declared hosts (or, for connectors that take
 *     listed URLs, to a public host after full checks)
 *   - resolves the host and refuses private, loopback, link-local and reserved
 *     addresses (SSRF), including after every redirect
 *   - honours robots.txt for our user agent (4xx = no file = allowed;
 *     5xx or unreachable = not fetched)
 *   - keeps to the connector's per-host rate (process-wide), a timeout and a
 *     size cap; 429/5xx are retryable failures for the job queue, never retried
 *     in a tight loop here
 *   - sends no cookies and no authentication
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPrivateAddress, isPublicHttpUrlSyntax, robotsAllows } from "@/lib/research/providers";
import { SourceError } from "@/lib/research/types";
import type { SourceConnectorSpec } from "./connectors";

export const DISCOVERY_USER_AGENT = "VentureOS-Discovery/1.0 (respects robots.txt; low-rate public data research)";
const ROBOTS_TOKEN = "ventureos-discovery";

export interface FetchPlan {
  url: string;
  method?: "GET" | "POST";
  /** JSON body for POST. */
  body?: unknown;
  /** "zip" and "csv" are binary/plain downloads of published datasets (market intelligence). */
  accept: "json" | "xml" | "html" | "zip" | "csv";
  /** Opaque label kept with the response (e.g. the search term). */
  label?: string;
}

export interface FetchedResponse {
  plan: FetchPlan;
  status: number;
  finalUrl: string;
  contentType: string;
  body: string;
  /** Raw bytes for "zip" downloads (body is empty then). */
  data?: Buffer;
  bytes: number;
  sha256: string;
  robots: "allowed";
  requestedAt: Date;
}

export interface FetcherOptions {
  userAgent?: string;
  timeoutMs?: number;
  maxBytes?: number;
  /** Size cap for "zip" and "csv" dataset downloads (default 8 MB). */
  maxDatasetBytes?: number;
  fetchImpl?: typeof fetch;
  resolve?: (host: string) => Promise<string[]>;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** TESTS ONLY: allow loopback (a local test server). Ignored outside NODE_ENV=test. */
  allowPrivateHostsForTests?: boolean;
  /** TESTS ONLY: share no rate-limit state with other fetchers. */
  isolatedRateLimits?: boolean;
}

// Process-wide per-host schedule so parallel jobs in one worker share the limit.
const SHARED_NEXT_SLOT = new Map<string, number>();
const ROBOTS_TTL_MS = 6 * 3600_000;

const ACCEPT: Record<FetchPlan["accept"], string> = {
  json: "application/json",
  xml: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8",
  html: "text/html, application/xhtml+xml;q=0.9, text/plain;q=0.8",
  zip: "application/zip, application/x-zip-compressed;q=0.9, application/octet-stream;q=0.5",
  csv: "text/csv, text/plain;q=0.9, application/octet-stream;q=0.5",
};
const CONTENT_OK: Record<FetchPlan["accept"], RegExp> = {
  json: /^application\/(json|[\w.+-]+\+json)/,
  xml: /^(application\/(rss\+xml|atom\+xml|xml|rdf\+xml)|text\/xml)/,
  html: /^(text\/(html|plain)|application\/xhtml\+xml)/,
  zip: /^(application\/(zip|x-zip-compressed|octet-stream))/,
  csv: /^(text\/(csv|plain)|application\/(csv|octet-stream))/,
};


export class PublicSourceFetcher {
  private readonly o: Required<Omit<FetcherOptions, "fetchImpl" | "resolve">> & { fetchImpl: typeof fetch; resolve: (h: string) => Promise<string[]> };
  private readonly nextSlot: Map<string, number>;
  private readonly robots = new Map<string, { txt: string; at: number }>();
  requestsMade = 0;

  constructor(opts: FetcherOptions = {}) {
    this.o = {
      userAgent: opts.userAgent ?? DISCOVERY_USER_AGENT, timeoutMs: opts.timeoutMs ?? 15_000, maxBytes: opts.maxBytes ?? 2_000_000, maxDatasetBytes: opts.maxDatasetBytes ?? 8_000_000,
      fetchImpl: opts.fetchImpl ?? fetch, resolve: opts.resolve ?? (async (h) => (await lookup(h, { all: true })).map((a) => a.address)),
      now: opts.now ?? Date.now, sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      allowPrivateHostsForTests: opts.allowPrivateHostsForTests === true && process.env.NODE_ENV === "test",
      isolatedRateLimits: opts.isolatedRateLimits === true,
    };
    this.nextSlot = this.o.isolatedRateLimits ? new Map() : SHARED_NEXT_SLOT;
  }

  /** The SEC asks automated tools to declare themselves; an operator can set a contact. */
  userAgentFor(spec: SourceConnectorSpec): string {
    if ((spec.id === "sec_edgar_fts" || spec.id.startsWith("sec_company_")) && process.env.SEC_EDGAR_USER_AGENT?.trim()) return process.env.SEC_EDGAR_USER_AGENT.trim().slice(0, 200);
    return this.o.userAgent;
  }

  /** URL policy for a connector. Throws a non-retryable SourceError when refused. */
  checkUrl(spec: SourceConnectorSpec, raw: string): URL {
    if (!isPublicHttpUrlSyntax(raw)) throw new SourceError("Refused: not a public http(s) URL", raw, false);
    const u = new URL(raw);
    if (u.port && !["80", "443"].includes(u.port)) throw new SourceError("Refused: non-standard port", raw, false);
    if (spec.hosts.length) {
      if (u.protocol !== "https:") throw new SourceError("Refused: connector APIs are reached over https only", raw, false);
      if (!spec.hosts.includes(u.hostname.toLowerCase())) throw new SourceError(`Refused: ${u.hostname} is not a host of the ${spec.label} connector`, raw, false);
    }
    if (isIP(u.hostname.replace(/^\[|\]$/g, ""))) throw new SourceError("Refused: IP-address URLs are not fetched", raw, false);
    return u;
  }

  private async assertPublicHost(u: URL) {
    if (this.o.allowPrivateHostsForTests) return;
    let addrs: string[];
    try { addrs = await this.o.resolve(u.hostname); } catch { throw new SourceError("Host could not be resolved", u.href, true); }
    if (!addrs.length || addrs.some(isPrivateAddress)) throw new SourceError("Refused: the host resolves to a private or reserved address", u.href, false);
  }

  /** Waits for the host's next slot (spacing = 60s / requestsPerMinute). */
  private async throttle(host: string, perMinute: number) {
    const spacing = Math.ceil(60_000 / Math.max(1, perMinute));
    const now = this.o.now();
    const slot = Math.max(now, this.nextSlot.get(host) ?? 0);
    this.nextSlot.set(host, slot + spacing);
    if (slot > now) await this.o.sleep(slot - now);
  }

  private async raw(u: URL, init: { method: string; headers: Record<string, string>; body?: string }, signal?: AbortSignal): Promise<Response> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.o.timeoutMs);
    const onAbort = () => ctl.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      this.requestsMade++;
      return await this.o.fetchImpl(u, { ...init, redirect: "manual", signal: ctl.signal, credentials: "omit" } as RequestInit);
    } catch (e) {
      throw new SourceError(signal?.aborted ? "Cancelled" : ctl.signal.aborted ? `Timed out after ${this.o.timeoutMs} ms` : `Fetch failed: ${(e as Error).message}`, u.href, !signal?.aborted);
    } finally {
      clearTimeout(t);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  async robotsAllowed(spec: SourceConnectorSpec, u: URL, signal?: AbortSignal): Promise<boolean> {
    const cached = this.robots.get(u.origin);
    let txt: string;
    if (cached && this.o.now() - cached.at < ROBOTS_TTL_MS) txt = cached.txt;
    else {
      const ru = new URL("/robots.txt", u);
      await this.assertPublicHost(ru);
      await this.throttle(ru.host, spec.rateLimit.requestsPerMinute || 10);
      const r = await this.raw(ru, { method: "GET", headers: { "user-agent": this.userAgentFor(spec), accept: "text/plain" } }, signal);
      if (r.status >= 200 && r.status < 300) txt = (await readCapped(r, 500_000)).buf.toString("utf8");
      else if (r.status >= 300 && r.status < 500) txt = ""; // no robots.txt (or redirected away): allowed
      else throw new SourceError(`robots.txt returned HTTP ${r.status}; not fetched`, ru.href, true);
      this.robots.set(u.origin, { txt, at: this.o.now() });
    }
    return robotsAllows(txt, ROBOTS_TOKEN, `${u.pathname}${u.search}`);
  }

  async fetch(spec: SourceConnectorSpec, plan: FetchPlan, signal?: AbortSignal): Promise<FetchedResponse> {
    if (spec.paid) throw new SourceError("Refused: paid connectors are never used", plan.url, false);
    if (!(spec.status === "operational" || spec.status === "limited")) throw new SourceError(`Refused: the ${spec.label} connector is ${spec.status.replace(/_/g, " ")}`, plan.url, false);
    let u = this.checkUrl(spec, plan.url);
    const requestedAt = new Date(this.o.now());
    for (let hop = 0; hop <= 3; hop++) {
      await this.assertPublicHost(u);
      if (!(await this.robotsAllowed(spec, u, signal))) throw new SourceError("robots.txt disallows this URL; not fetched", u.href, false);
      await this.throttle(u.host, spec.rateLimit.requestsPerMinute);
      const headers: Record<string, string> = { "user-agent": this.userAgentFor(spec), accept: ACCEPT[plan.accept] };
      const post = plan.method === "POST" && hop === 0;
      if (post) headers["content-type"] = "application/json";
      const r = await this.raw(u, { method: post ? "POST" : "GET", headers, body: post ? JSON.stringify(plan.body ?? {}) : undefined }, signal);
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        u = this.checkUrl(spec, new URL(r.headers.get("location")!, u).href);
        continue;
      }
      if (r.status === 429 || r.status >= 500) throw new SourceError(`HTTP ${r.status}${r.headers.get("retry-after") ? ` (retry after ${r.headers.get("retry-after")}s)` : ""}`, u.href, true);
      if (r.status < 200 || r.status >= 300) throw new SourceError(`HTTP ${r.status}`, u.href, r.status === 408);
      const ct = (r.headers.get("content-type") ?? "").toLowerCase();
      if (!CONTENT_OK[plan.accept].test(ct)) throw new SourceError(`Unexpected content type ${ct || "(none)"}`, u.href, false);
      const binary = plan.accept === "zip";
      const cap = plan.accept === "zip" || plan.accept === "csv" ? this.o.maxDatasetBytes : this.o.maxBytes;
      const { buf, truncated } = await readCapped(r, cap);
      if (truncated) throw new SourceError(`Response larger than ${cap} bytes; refused`, u.href, false);
      const text = binary ? "" : buf.toString("utf8");
      return { plan, status: r.status, finalUrl: u.href, contentType: ct, body: text, data: binary ? buf : undefined, bytes: buf.byteLength, sha256: createHash("sha256").update(buf).digest("hex"), robots: "allowed", requestedAt };
    }
    throw new SourceError("Too many redirects", plan.url, false);
  }
}

async function readCapped(r: Response, max: number): Promise<{ buf: Buffer; truncated: boolean }> {
  if (!r.body) return { buf: Buffer.alloc(0), truncated: false };
  const reader = r.body.getReader();
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { await reader.cancel(); return { buf: Buffer.concat(chunks), truncated: true }; }
    chunks.push(value);
  }
  return { buf: Buffer.concat(chunks), truncated: false };
}
