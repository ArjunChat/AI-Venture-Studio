/**
 * Connector adapters (pure): turn a source configuration into request plans,
 * and a fetched response into raw items. No I/O here — the fetcher performs
 * requests and the worker persists items — so every adapter is testable
 * against recorded fixtures.
 *
 * Each item keeps what is needed for provenance (external id, canonical link,
 * publication date) and an `origin`: the independent publisher/author group it
 * came from (a repository, a company, an agency). Two items with the same
 * origin are NOT independent sources.
 */
import { connector, type SourceConnectorSpec } from "./connectors";
import type { FetchPlan, FetchedResponse } from "./fetcher";
import { decodeEntities, hostOf, matchesTerm, normalizeContent } from "./normalize";

export interface SourceConfig {
  terms?: string[];
  urls?: string[];
  forms?: string[];
  site?: string;
}

/** Incremental cursor: the newest publication time seen per request label. */
export type SourceCursor = Record<string, string>;

export interface RawItem {
  externalId: string;
  url: string;
  title: string;
  /** Normalized, redacted, bounded text (untrusted data). */
  text: string;
  publishedAt: string | null;
  /** Independent origin (repository, company, agency, host). */
  origin: string;
  /** Organizations named by the source's own structured fields. */
  organizations: string[];
  /** Numeric facts the source states (amount, comments, score...). Never inferred. */
  metrics: Record<string, number>;
  /** The search term or feed that produced it. */
  query: string | null;
  flags: string[];
  /** Source-structured labels (agency, product, issue, tags). */
  labels: string[];
}

export interface ConnectorAdapter {
  id: string;
  /** Request plans for one run, newest-first where the API allows. */
  plan(config: SourceConfig, cursor: SourceCursor, now: Date): FetchPlan[];
  parse(res: FetchedResponse): RawItem[];
}

const enc = encodeURIComponent;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (now: Date, n: number) => new Date(now.getTime() - n * 86400_000);
const asArr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const iso = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  const d = typeof v === "number" ? new Date(v * 1000) : new Date(str(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const json = (res: FetchedResponse): Record<string, unknown> => {
  try { const v = JSON.parse(res.body); return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; } catch { return {}; }
};
const clean = (s: string, opts: { html?: boolean; max?: number } = {}) => normalizeContent(s, { html: opts.html ?? true, maxChars: opts.max ?? 4000 });
const metrics = (o: Record<string, number | null>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as Record<string, number>;
/** Only https links to the expected host are kept as source links. */
const safeLink = (u: unknown, hosts: string[]): string | null => {
  try { const x = new URL(str(u)); return x.protocol === "https:" && hosts.some((h) => x.hostname === h || x.hostname.endsWith(`.${h}`)) ? x.href : null; } catch { return null; }
};
const terms = (c: SourceConfig) => (c.terms ?? []).map((t) => t.trim()).filter((t) => t.length >= 2 && t.length <= 120).slice(0, 5);

function item(base: Omit<RawItem, "flags" | "text"> & { body: string; html?: boolean; max?: number }): RawItem {
  const t = clean(base.title, { html: true, max: 300 });
  const b = clean(base.body, { html: base.html, max: base.max });
  const { body: _b, html: _h, max: _m, ...rest } = base;
  return { ...rest, title: t.text || "(untitled)", text: b.text, flags: [...new Set([...t.flags, ...b.flags])] };
}

const relevant = (res: FetchedResponse) => (i: RawItem) => matchesTerm(res.plan.label, `${i.title} ${i.text}`);
/** Exact-phrase form of a multi-word term for APIs that support quoted phrases. */
const phrase = (t: string) => (/\s/.test(t) ? `"${t.replace(/"/g, "")}"` : t);

// ---------------------------------------------------------------------------

const federalRegister: ConnectorAdapter = {
  id: "federal_register",
  plan(config, cursor, now) {
    return terms(config).map((t) => {
      const since = cursor[t] ? cursor[t].slice(0, 10) : isoDay(daysAgo(now, 90));
      const q = [`conditions[term]=${enc(phrase(t))}`, `conditions[publication_date][gte]=${since}`, "order=newest", "per_page=20",
        ...["title", "abstract", "document_number", "html_url", "publication_date", "type", "agencies"].map((f) => `fields[]=${f}`)].join("&");
      return { url: `https://www.federalregister.gov/api/v1/documents.json?${q}`, accept: "json" as const, label: t };
    });
  },
  parse(res) {
    return asArr<Record<string, unknown>>(json(res).results).flatMap((r) => {
      const url = safeLink(r.html_url, ["federalregister.gov"]);
      const id = str(r.document_number);
      if (!url || !id) return [];
      const agencies = asArr<Record<string, unknown>>(r.agencies).map((a) => str(a.name || a.raw_name)).filter(Boolean);
      return [item({ externalId: id, url, title: str(r.title), body: str(r.abstract), html: false, publishedAt: iso(r.publication_date), origin: agencies[0] ?? "federal_register",
        organizations: agencies, metrics: {}, query: res.plan.label ?? null, labels: [str(r.type), ...agencies].filter(Boolean) })];
    });
  },
};

const secEdgar: ConnectorAdapter = {
  id: "sec_edgar_fts",
  plan(config, cursor, now) {
    const forms = (config.forms?.length ? config.forms : ["10-K"]).map((f) => f.trim().toUpperCase()).filter((f) => /^[0-9A-Z/-]{2,12}$/.test(f)).slice(0, 3).join(",") || "10-K";
    return terms(config).map((t) => {
      const since = cursor[t] ? cursor[t].slice(0, 10) : isoDay(daysAgo(now, 365));
      return { url: `https://efts.sec.gov/LATEST/search-index?q=${enc(`"${t}"`)}&forms=${enc(forms)}&dateRange=custom&startdt=${since}&enddt=${isoDay(now)}`, accept: "json" as const, label: t };
    });
  },
  parse(res) {
    const hits = asArr<Record<string, unknown>>((json(res).hits as Record<string, unknown> | undefined)?.hits);
    return hits.flatMap((h) => {
      const s = (h._source ?? {}) as Record<string, unknown>;
      const id = str(h._id);
      const adsh = str(s.adsh);
      const cik = str(asArr<string>(s.ciks)[0]).replace(/^0+/, "");
      if (!id || !adsh || !cik) return [];
      const file = id.split(":")[1] ?? "";
      const url = `https://www.sec.gov/Archives/edgar/data/${cik}/${adsh.replace(/-/g, "")}/${enc(file)}`;
      const company = str(asArr<string>(s.display_names)[0]).replace(/\s*\(CIK[^)]*\)\s*$/i, "").replace(/\s+/g, " ").trim();
      const term = res.plan.label ?? "";
      const body = `${company} filed a ${str(s.form)} (${str(s.file_description) || "filing"}) for the period ending ${str(s.period_ending) || "unknown"} whose text contains the phrase "${term}".`;
      return [item({ externalId: id, url, title: `${company}: ${str(s.form)} mentioning "${term}"`, body, html: false, publishedAt: iso(s.file_date), origin: `cik:${cik}`,
        organizations: company ? [company] : [], metrics: {}, query: term || null, labels: [str(s.form), ...asArr<string>(s.sics).map((x) => `SIC ${x}`)].filter(Boolean) })];
    });
  },
};

const usaspending: ConnectorAdapter = {
  id: "usaspending_awards",
  plan(config, cursor, now) {
    return terms(config).map((t) => ({
      url: "https://api.usaspending.gov/api/v2/search/spending_by_award/", method: "POST" as const, accept: "json" as const, label: t,
      body: {
        filters: { keywords: [t], award_type_codes: ["A", "B", "C", "D"], time_period: [{ start_date: cursor[t] ? cursor[t].slice(0, 10) : isoDay(daysAgo(now, 730)), end_date: isoDay(now) }] },
        fields: ["Award ID", "Recipient Name", "Award Amount", "Awarding Agency", "Start Date", "Description", "generated_internal_id"],
        limit: 20, page: 1, sort: "Start Date", order: "desc",
      },
    }));
  },
  parse(res) {
    return asArr<Record<string, unknown>>(json(res).results).flatMap((r) => {
      const gid = str(r.generated_internal_id);
      if (!/^[A-Za-z0-9_.-]{4,200}$/.test(gid)) return [];
      const recipient = str(r["Recipient Name"]).trim();
      const agency = str(r["Awarding Agency"]).trim();
      const amount = num(r["Award Amount"]);
      const body = `${agency || "A federal agency"} awarded ${amount != null ? `$${Math.round(amount).toLocaleString("en-US")}` : "an undisclosed amount"} to ${recipient || "a recipient"}: ${str(r.Description)}`;
      return [item({ externalId: gid, url: `https://www.usaspending.gov/award/${enc(gid)}`, title: `${agency}: award to ${recipient}`, body, html: false, publishedAt: iso(r["Start Date"]),
        origin: agency || "usaspending", organizations: [recipient, agency].filter(Boolean), metrics: metrics({ award_amount_usd: amount }), query: res.plan.label ?? null, labels: [agency].filter(Boolean) })];
    });
  },
};

const githubIssues: ConnectorAdapter = {
  id: "github_issues",
  plan(config, cursor, now) {
    return terms(config).map((t) => {
      const since = cursor[t] ? cursor[t].slice(0, 10) : isoDay(daysAgo(now, 180));
      return { url: `https://api.github.com/search/issues?q=${enc(`${phrase(t)} is:issue created:>=${since}`)}&sort=created&order=desc&per_page=20`, accept: "json" as const, label: t };
    });
  },
  parse(res) {
    return asArr<Record<string, unknown>>(json(res).items).flatMap((r) => {
      const url = safeLink(r.html_url, ["github.com"]);
      if (!url || r.pull_request) return [];
      const repo = str(r.repository_url).replace(/^https:\/\/api\.github\.com\/repos\//, "");
      const reactions = (r.reactions ?? {}) as Record<string, unknown>;
      return [item({ externalId: String(r.id), url, title: str(r.title), body: str(r.body), html: false, max: 3000, publishedAt: iso(r.created_at), origin: `repo:${repo.toLowerCase()}`,
        organizations: [], metrics: metrics({ comments: num(r.comments), reactions: num(reactions.total_count) }), query: res.plan.label ?? null,
        labels: asArr<Record<string, unknown>>(r.labels).map((l) => str(l.name)).filter(Boolean).slice(0, 10) })];
    }).filter(relevant(res));
  },
};

const hackerNews: ConnectorAdapter = {
  id: "hacker_news",
  plan(config, cursor, now) {
    return terms(config).map((t) => {
      const since = Math.floor(new Date(cursor[t] ?? daysAgo(now, 180)).getTime() / 1000);
      return { url: `https://hn.algolia.com/api/v1/search_by_date?query=${enc(t)}&tags=(story,comment)&numericFilters=${enc(`created_at_i>${since}`)}&hitsPerPage=30`, accept: "json" as const, label: t };
    });
  },
  parse(res) {
    return asArr<Record<string, unknown>>(json(res).hits).flatMap((h) => {
      const id = str(h.objectID);
      if (!/^\d{1,12}$/.test(id)) return [];
      const isComment = h.comment_text != null;
      const body = str(isComment ? h.comment_text : h.story_text || "");
      const title = isComment ? `Comment on: ${str(h.story_title)}` : str(h.title);
      return [item({ externalId: id, url: `https://news.ycombinator.com/item?id=${id}`, title, body: body || title, html: true, max: 3000, publishedAt: iso(h.created_at),
        // One author is one origin; the name itself is not stored.
        origin: `hn-author:${hashString(str(h.author))}`, organizations: [], metrics: metrics({ points: num(h.points), comments: num(h.num_comments) }), query: res.plan.label ?? null, labels: [isComment ? "comment" : "story"] })];
    }).filter(relevant(res));
  },
};

const stackExchange: ConnectorAdapter = {
  id: "stack_exchange",
  plan(config, cursor, now) {
    const site = /^[a-z.]{2,40}$/.test(config.site ?? "") ? config.site! : "stackoverflow";
    return terms(config).map((t) => {
      const since = Math.floor(new Date(cursor[t] ?? daysAgo(now, 365)).getTime() / 1000);
      return { url: `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=creation&q=${enc(t)}&site=${site}&fromdate=${since}&pagesize=20&filter=withbody`, accept: "json" as const, label: t };
    });
  },
  parse(res) {
    return asArr<Record<string, unknown>>(json(res).items).flatMap((q) => {
      const url = safeLink(q.link, ["stackoverflow.com", "stackexchange.com", "serverfault.com", "superuser.com", "askubuntu.com"]);
      if (!url) return [];
      const owner = (q.owner ?? {}) as Record<string, unknown>;
      return [item({ externalId: String(q.question_id), url, title: decodeEntities(str(q.title)), body: str(q.body), html: true, max: 3000, publishedAt: iso(q.creation_date),
        origin: `se-user:${hashString(str(owner.user_id ?? owner.display_name))}`, organizations: [], metrics: metrics({ score: num(q.score), views: num(q.view_count), answers: num(q.answer_count) }),
        query: res.plan.label ?? null, labels: asArr<string>(q.tags).slice(0, 10) })];
    }).filter(relevant(res));
  },
};

const cfpb: ConnectorAdapter = {
  id: "cfpb_complaints",
  plan(config, cursor, now) {
    return terms(config).map((t) => {
      const since = cursor[t] ? cursor[t].slice(0, 10) : isoDay(daysAgo(now, 365));
      return { url: `https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/?search_term=${enc(t)}&has_narrative=true&size=25&sort=created_date_desc&no_aggs=true&date_received_min=${since}`, accept: "json" as const, label: t };
    });
  },
  parse(res) {
    const hits = asArr<Record<string, unknown>>((json(res).hits as Record<string, unknown> | undefined)?.hits);
    return hits.flatMap((h) => {
      const s = (h._source ?? {}) as Record<string, unknown>;
      const id = str(s.complaint_id || h._id);
      if (!/^\d{1,12}$/.test(id)) return [];
      const company = str(s.company).trim();
      const narrative = str(s.complaint_what_happened);
      const issue = [str(s.issue), str(s.sub_issue)].filter(Boolean).join(": ");
      return [item({ externalId: id, url: `https://www.consumerfinance.gov/data-research/consumer-complaints/search/detail/${id}`, title: `${str(s.product)} — ${issue || "complaint"}${company ? ` (${company})` : ""}`,
        body: narrative || issue, html: false, max: 3000, publishedAt: iso(s.date_received), origin: `consumer:${id}`, organizations: company ? [company] : [], metrics: {},
        query: res.plan.label ?? null, labels: [str(s.product), str(s.sub_product), str(s.issue)].filter(Boolean) })];
    });
  },
};

/** RSS 2.0 and Atom, parsed with bounded regular expressions (no XML entities expansion, no DTDs). */
export function parseFeed(xml: string): { id: string; link: string; title: string; summary: string; published: string | null }[] {
  const body = xml.replace(/<!DOCTYPE[\s\S]*?>/gi, "").slice(0, 2_000_000);
  const tag = (s: string, n: string) => { const m = s.match(new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`, "i")); return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim() : ""; };
  const blocks = [...body.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].slice(0, 100).map((m) => m[0]);
  return blocks.map((b) => {
    const atomLink = b.match(/<link\b[^>]*href="([^"]+)"[^>]*\/?>/i)?.[1] ?? "";
    const link = decodeEntities(tag(b, "link") || atomLink);
    return { id: decodeEntities(tag(b, "guid") || tag(b, "id") || link), link, title: tag(b, "title"), summary: tag(b, "description") || tag(b, "summary") || tag(b, "content"), published: iso(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date")) };
  }).filter((e) => e.link || e.id);
}

const rssFeeds: ConnectorAdapter = {
  id: "rss_feeds",
  plan(config) {
    return (config.urls ?? []).slice(0, 20).map((u) => ({ url: u, accept: "xml" as const, label: u }));
  },
  parse(res) {
    const feedHost = hostOf(res.finalUrl) ?? "feed";
    return parseFeed(res.body).flatMap((e) => {
      let link: string;
      try { const x = new URL(e.link || e.id); if (x.protocol !== "https:" && x.protocol !== "http:") return []; link = x.href; } catch { return []; }
      return [item({ externalId: e.id.slice(0, 500), url: link, title: e.title, body: e.summary || e.title, html: true, max: 2000, publishedAt: e.published,
        origin: `host:${hostOf(link) ?? feedHost}`, organizations: [], metrics: {}, query: res.plan.label ?? null, labels: [feedHost] })];
    });
  },
};

const webPages: ConnectorAdapter = {
  id: "public_web_pages",
  plan(config) {
    return (config.urls ?? []).slice(0, 20).map((u) => ({ url: u, accept: "html" as const, label: u }));
  },
  parse(res) {
    const title = res.body.match(/<title[^>]*>([\s\S]{0,400}?)<\/title>/i)?.[1] ?? res.finalUrl;
    const host = hostOf(res.finalUrl) ?? "web";
    // A page is identified by its URL; a changed page (new hash) is an update, not a new item.
    return [item({ externalId: res.finalUrl, url: res.finalUrl, title, body: res.body, html: true, max: 8000, publishedAt: null, origin: `host:${host}`, organizations: [], metrics: {}, query: res.plan.label ?? null, labels: [host] })];
  },
};

export const ADAPTERS: Record<string, ConnectorAdapter> = Object.fromEntries(
  [federalRegister, secEdgar, usaspending, githubIssues, hackerNews, stackExchange, cfpb, rssFeeds, webPages].map((a) => [a.id, a]),
);

export function adapterFor(connectorId: string): { spec: SourceConnectorSpec; adapter: ConnectorAdapter } | null {
  const spec = connector(connectorId);
  const adapter = ADAPTERS[connectorId];
  return spec && adapter ? { spec, adapter } : null;
}

/** Advances the cursor to the newest publication date seen per request label. */
export function advanceCursor(cursor: SourceCursor, items: RawItem[]): SourceCursor {
  const next = { ...cursor };
  for (const i of items) {
    if (!i.query || !i.publishedAt) continue;
    if (!next[i.query] || i.publishedAt > next[i.query]) next[i.query] = i.publishedAt;
  }
  return next;
}

/** Short non-reversible tag used to group items by author without storing the name. */
export function hashString(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** Validates a source configuration against its connector's declared fields. Returns problems (empty = valid). */
export function validateSourceConfig(connectorId: string, config: SourceConfig): string[] {
  const spec = connector(connectorId);
  if (!spec) return ["Unknown connector"];
  const problems: string[] = [];
  for (const f of spec.config) {
    const v = config[f.key];
    const list = Array.isArray(v) ? v : v ? [v] : [];
    if (f.required && !list.length) problems.push(`${f.label} required`);
    if (list.length > f.max) problems.push(`At most ${f.max} ${f.label.toLowerCase()}`);
    if (f.key === "urls") for (const u of list as string[]) {
      try { const x = new URL(u); if (!["https:", "http:"].includes(x.protocol) || x.username || x.password) problems.push(`Not a public http(s) URL: ${u.slice(0, 80)}`); } catch { problems.push(`Invalid URL: ${String(u).slice(0, 80)}`); }
    }
  }
  return problems;
}
