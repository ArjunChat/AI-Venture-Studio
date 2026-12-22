/**
 * Public market datasets (pure: registry and parsers; no I/O).
 *
 * Market intelligence uses free, published government data only. Each
 * dataset records who publishes it, its licence, how we read it, and what it
 * cannot tell us. Parsers turn the published file or response into typed
 * statistics; any value the publisher suppressed or did not publish stays
 * null. Nothing here estimates, interpolates or invents a statistic.
 *
 * Datasets are fetched by the background worker through the same public
 * fetcher as discovery (robots.txt, SSRF checks, rate limits, size cap).
 */
import { inflateRawSync } from "node:zlib";
import type { SourceConnectorSpec } from "@/lib/discovery/connectors";

export type DatasetKey = "census_cbp" | "census_naics_titles" | "usaspending_naics" | "sec_company_tickers" | "sec_company_revenue" | "federal_register_count";

export interface DatasetSpec {
  key: DatasetKey;
  label: string;
  publisher: string;
  docsUrl: string;
  license: string;
  /** How the numbers are read. */
  methodology: string;
  /** What the dataset cannot tell us. */
  limitations: string[];
  /** Days before a stored copy is fetched again. */
  refreshDays: number;
  /** The fetch spec used by the public fetcher (hosts, rate limit, status). */
  connector: SourceConnectorSpec;
}

const base = (o: Pick<SourceConnectorSpec, "id" | "label" | "publisher" | "hosts" | "docsUrl" | "license" | "terms" | "rateLimit" | "extractionMethod" | "limitations" | "baseReliability" | "statusReason">): SourceConnectorSpec => ({
  ...o, kind: "government", status: "operational", sourceType: "statistics", minCadenceMinutes: 1440, defaultCadenceMinutes: 43200,
  paid: false, requiresNetwork: true, backedBy: [], config: [], env: [], liveCheck: null,
});

/** County Business Patterns vintages used: the latest published year and the year before (for growth). */
export const CBP_VINTAGES = [2022, 2021] as const;
export const cbpUrl = (year: number) => `https://www2.census.gov/programs-surveys/cbp/datasets/${year}/cbp${String(year).slice(2)}us.zip`;
export const NAICS_TITLES_URL = "https://www2.census.gov/programs-surveys/cbp/technical-documentation/reference/naics-descriptions/naics2017.txt";
export const SEC_TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
export const secRevenueUrl = (cik: number, concept: string) => `https://data.sec.gov/api/xbrl/companyconcept/CIK${String(cik).padStart(10, "0")}/us-gaap/${concept}.json`;
export const SEC_REVENUE_CONCEPTS = ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "SalesRevenueNet"] as const;
export const USASPENDING_NAICS_URL = "https://api.usaspending.gov/api/v2/search/spending_by_category/naics/";

export const DATASETS: Record<DatasetKey, DatasetSpec> = {
  census_cbp: {
    key: "census_cbp", label: "County Business Patterns (US totals)", publisher: "US Census Bureau",
    docsUrl: "https://www.census.gov/programs-surveys/cbp.html", license: "US government data: public domain",
    methodology: "Published national file: establishments, employees and annual payroll per NAICS code (all legal forms), and establishment counts by employee-size class. Read as published; noise-flagged values keep their flag.",
    limitations: [
      "Counts establishments (locations), not firms: a company with many sites counts many times.",
      "Excludes businesses without employees (sole proprietors), most government and farm employment.",
      "Published with a lag of about two years; noise is added to protect respondents.",
      "Says how many potential customers exist, not how many have the problem or would buy.",
    ],
    refreshDays: 120,
    connector: base({
      id: "census_cbp_files", label: "Census County Business Patterns files", publisher: "US Census Bureau", hosts: ["www2.census.gov"],
      docsUrl: "https://www.census.gov/programs-surveys/cbp/data/datasets.html", license: "US government data: public domain",
      terms: "Published download files; no key. www2.census.gov/robots.txt does not restrict them for our user agent.",
      rateLimit: { requestsPerMinute: 6, publisherLimit: "None published; we keep to 6/min" }, extractionMethod: "ZIP with one CSV; national rows per NAICS",
      limitations: ["Establishments, not firms", "Employer businesses only"], baseReliability: 0.9,
      statusReason: "Published download files, no key (the Census API itself needs a key; the files do not).",
    }),
  },
  census_naics_titles: {
    key: "census_naics_titles", label: "NAICS 2017 code titles (CBP reference)", publisher: "US Census Bureau",
    docsUrl: "https://www.census.gov/naics/", license: "US government data: public domain",
    methodology: "Reference list of NAICS codes and titles as used by County Business Patterns.",
    limitations: ["Titles only; a code describes what a business does, not what it buys."],
    refreshDays: 365,
    connector: base({
      id: "census_naics_titles", label: "Census NAICS titles", publisher: "US Census Bureau", hosts: ["www2.census.gov"],
      docsUrl: "https://www.census.gov/naics/", license: "US government data: public domain", terms: "Published reference file; no key.",
      rateLimit: { requestsPerMinute: 6, publisherLimit: "None published; we keep to 6/min" }, extractionMethod: "CSV of code and title", limitations: [], baseReliability: 0.95,
      statusReason: "Published reference file, no key.",
    }),
  },
  usaspending_naics: {
    key: "usaspending_naics", label: "Federal contract obligations by NAICS (USAspending)", publisher: "US Department of the Treasury (USAspending.gov)",
    docsUrl: "https://api.usaspending.gov/docs/endpoints", license: "US government data: public domain",
    methodology: "Sum of federal contract obligations in one fiscal year to recipients classified under the NAICS code (spending_by_category/naics).",
    limitations: [
      "Federal government purchases FROM businesses in this industry; not what these businesses spend, and not private-sector demand.",
      "Classified by the recipient's NAICS on each award, which can be inconsistent.",
    ],
    refreshDays: 90,
    connector: base({
      id: "usaspending_naics", label: "USAspending spending by NAICS", publisher: "US Department of the Treasury", hosts: ["api.usaspending.gov"],
      docsUrl: "https://api.usaspending.gov/docs/endpoints", license: "US government data: public domain", terms: "Public API, no key.",
      rateLimit: { requestsPerMinute: 10, publisherLimit: "None published; we keep to 10/min" }, extractionMethod: "JSON: code, name, amount", limitations: [], baseReliability: 0.85,
      statusReason: "Public JSON API, no key.",
    }),
  },
  sec_company_tickers: {
    key: "sec_company_tickers", label: "SEC company tickers", publisher: "US Securities and Exchange Commission",
    docsUrl: "https://www.sec.gov/os/accessing-edgar-data", license: "US government data: public domain",
    methodology: "Registrant names and Central Index Keys, used to match competitor names to SEC filers by normalized exact name.",
    limitations: ["Public companies only; most competitors of a new venture are private and will not match.", "Exact-name matching misses brand names that differ from the legal name."],
    refreshDays: 30,
    connector: base({
      id: "sec_company_tickers", label: "SEC company tickers", publisher: "US Securities and Exchange Commission", hosts: ["www.sec.gov"],
      docsUrl: "https://www.sec.gov/os/accessing-edgar-data", license: "US government data: public domain",
      terms: "SEC fair-access policy: at most 10 requests/second with a declared User-Agent (SEC_EDGAR_USER_AGENT adds your contact).",
      rateLimit: { requestsPerMinute: 20, publisherLimit: "10 requests/second" }, extractionMethod: "JSON: cik_str, ticker, title", limitations: [], baseReliability: 0.95,
      statusReason: "Published JSON file, no key.",
    }),
  },
  sec_company_revenue: {
    key: "sec_company_revenue", label: "Reported annual revenue (SEC XBRL company concept)", publisher: "US Securities and Exchange Commission",
    docsUrl: "https://www.sec.gov/edgar/sec-api-documentation", license: "US government data: public domain. Figures are the filers' own statements.",
    methodology: "Latest full-year value reported on a 10-K for the first available revenue concept (ASC 606 revenue, then Revenues).",
    limitations: ["Company-wide revenue, not revenue from the product that competes.", "Filer statements, audited but not verified by VentureOS."],
    refreshDays: 90,
    connector: base({
      id: "sec_company_revenue", label: "SEC XBRL company concept", publisher: "US Securities and Exchange Commission", hosts: ["data.sec.gov"],
      docsUrl: "https://www.sec.gov/edgar/sec-api-documentation", license: "US government data: public domain",
      terms: "SEC fair-access policy: at most 10 requests/second with a declared User-Agent.",
      rateLimit: { requestsPerMinute: 20, publisherLimit: "10 requests/second" }, extractionMethod: "JSON: units.USD facts with form and fiscal period", limitations: [], baseReliability: 0.9,
      statusReason: "Public JSON API, no key.",
    }),
  },
  federal_register_count: {
    key: "federal_register_count", label: "Federal Register documents on a topic", publisher: "Office of the Federal Register (NARA)",
    docsUrl: "https://www.federalregister.gov/developers/documentation/api/v1", license: "US government work: public domain",
    methodology: "Count of rules, proposed rules and notices in the last 24 months whose text contains the phrase, and the most recent titles.",
    limitations: ["A count of documents, not of obligations; a phrase can appear in unrelated documents."],
    refreshDays: 30,
    connector: base({
      id: "federal_register_count", label: "Federal Register count", publisher: "Office of the Federal Register (NARA)", hosts: ["www.federalregister.gov"],
      docsUrl: "https://www.federalregister.gov/developers/documentation/api/v1", license: "US government work: public domain", terms: "Public API, no key.",
      rateLimit: { requestsPerMinute: 30, publisherLimit: "No published limit; we keep to 30/min" }, extractionMethod: "JSON: count and results", limitations: [], baseReliability: 0.85,
      statusReason: "Public JSON API, no key.",
    }),
  },
};

export interface Provenance {
  dataset: DatasetKey;
  label: string;
  publisher: string;
  url: string;
  vintage: string;
  retrievedAt: string;
  sha256: string | null;
  license: string;
  methodology: string;
  limitations: string[];
}

export function provenanceOf(key: DatasetKey, o: { url: string; vintage: string; retrievedAt: string; sha256: string | null }): Provenance {
  const d = DATASETS[key];
  return { dataset: key, label: d.label, publisher: d.publisher, url: o.url, vintage: o.vintage, retrievedAt: o.retrievedAt, sha256: o.sha256, license: d.license, methodology: d.methodology, limitations: d.limitations };
}

// ---------------------------------------------------------------------------
// ZIP (one stored or deflated entry; enough for the Census files)
// ---------------------------------------------------------------------------
export function unzipEntries(buf: Buffer, maxUncompressed = 40_000_000): { name: string; data: Buffer }[] {
  // End of central directory record (search the last 64 KiB).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Not a ZIP file");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: { name: string; data: Buffer }[] = [];
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt ZIP directory");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString("utf8");
    p += 46 + nlen + xlen + clen;
    if (name.endsWith("/")) continue;
    total += usize;
    if (total > maxUncompressed) throw new Error("ZIP content larger than allowed");
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error("Corrupt ZIP entry");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw, { maxOutputLength: usize + 1 }) : null;
    if (!data) throw new Error(`Unsupported ZIP compression method ${method}`);
    out.push({ name, data });
  }
  return out;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** CBP codes are padded: "62----" (sector), "6211//" (industry group), "621111". */
export const normalizeNaics = (code: string) => code.replace(/[-/]/g, "").trim();

// ---------------------------------------------------------------------------
// County Business Patterns
// ---------------------------------------------------------------------------
export const SIZE_CLASSES = [
  { key: "n<5", label: "1–4 employees", min: 1, max: 4 },
  { key: "n5_9", label: "5–9", min: 5, max: 9 },
  { key: "n10_19", label: "10–19", min: 10, max: 19 },
  { key: "n20_49", label: "20–49", min: 20, max: 49 },
  { key: "n50_99", label: "50–99", min: 50, max: 99 },
  { key: "n100_249", label: "100–249", min: 100, max: 249 },
  { key: "n250_499", label: "250–499", min: 250, max: 499 },
  { key: "n500_999", label: "500–999", min: 500, max: 999 },
  { key: "n1000", label: "1,000+", min: 1000, max: null },
] as const;
export type SizeClassKey = (typeof SIZE_CLASSES)[number]["key"];

export interface CbpStatistic {
  naics: string;
  establishments: number | null;
  employees: number | null;
  /** Annual payroll in US dollars (published in $1,000). */
  annualPayrollUsd: number | null;
  /** Census noise flag for employment (G low, H moderate, J high; D/S withheld). */
  noise: string | null;
  /** Establishments by employee-size class; null when not published. */
  bySize: Record<SizeClassKey, number | null>;
}

const num = (s: string | undefined): number | null => {
  if (s == null) return null;
  const t = s.trim();
  if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
};

/** Parses the national CBP file; keeps the all-legal-forms row ("-") for each NAICS code. */
export function parseCbp(text: string): CbpStatistic[] {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const head = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const at = (k: string) => head.indexOf(k);
  const iN = at("naics"), iL = at("lfo"), iE = at("emp"), iEnf = at("emp_nf"), iA = at("ap"), iEst = at("est");
  if (iN < 0 || iEst < 0) throw new Error("Not a County Business Patterns file (no naics/est columns)");
  const out: CbpStatistic[] = [];
  for (const line of lines.slice(1)) {
    const f = parseCsvLine(line);
    if (iL >= 0 && f[iL]?.trim() !== "-") continue;
    const naics = normalizeNaics(f[iN] ?? "");
    const bySize = {} as Record<SizeClassKey, number | null>;
    for (const s of SIZE_CLASSES) { const i = at(s.key); bySize[s.key] = i >= 0 ? num(f[i]) : null; }
    const ap = iA >= 0 ? num(f[iA]) : null;
    const noise = iEnf >= 0 ? (f[iEnf]?.trim() || null) : null;
    out.push({ naics: naics || "total", establishments: num(f[iEst]), employees: iE >= 0 ? num(f[iE]) : null, annualPayrollUsd: ap == null ? null : ap * 1000, noise, bySize });
  }
  return out;
}

export function parseNaicsTitles(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const [code, title] = parseCsvLine(line);
    const c = normalizeNaics(code ?? "");
    if (c && title) out[c] = title.trim();
  }
  return out;
}

// ---------------------------------------------------------------------------
// USAspending
// ---------------------------------------------------------------------------
export interface FederalSpend { naics: string; name: string | null; obligationsUsd: number | null; fiscalYear: number }

/** Federal fiscal year N runs 1 Oct N-1 to 30 Sep N. Uses the last complete one. */
export function lastCompleteFiscalYear(now = new Date()): number {
  const y = now.getUTCFullYear();
  return now.getUTCMonth() >= 9 ? y : y - 1;
}
export const fiscalYearPeriod = (fy: number) => ({ start_date: `${fy - 1}-10-01`, end_date: `${fy}-09-30` });
export const usaspendingNaicsBody = (naics: string, fy: number) => ({ filters: { time_period: [fiscalYearPeriod(fy)], naics_codes: { require: [naics] } }, limit: 5, page: 1 });

export function parseUsaspendingNaics(json: unknown, naics: string, fy: number): FederalSpend {
  const r = (json as { results?: { code?: string; name?: string; amount?: number }[] })?.results ?? [];
  const hit = r.find((x) => x.code === naics);
  return { naics, name: hit?.name ?? null, obligationsUsd: typeof hit?.amount === "number" && Number.isFinite(hit.amount) ? Math.round(hit.amount) : hit ? null : 0, fiscalYear: fy };
}

// ---------------------------------------------------------------------------
// SEC
// ---------------------------------------------------------------------------
export interface SecCompany { cik: number; ticker: string; title: string; normalized: string }

const SUFFIX = /\b(incorporated|inc|corporation|corp|company|co|ltd|limited|llc|plc|holdings?|group|technologies|technology|the|sa|nv|ag)\b\.?/g;
export function normalizeCompanyName(s: string): string {
  return s.toLowerCase().replace(/&/g, " and ").replace(/[.,'’()]/g, " ").replace(SUFFIX, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

export function parseSecTickers(json: unknown): SecCompany[] {
  const rows = Object.values((json ?? {}) as Record<string, { cik_str?: number; ticker?: string; title?: string }>);
  return rows.filter((r) => typeof r.cik_str === "number" && r.title).map((r) => ({ cik: r.cik_str!, ticker: String(r.ticker ?? ""), title: String(r.title), normalized: normalizeCompanyName(String(r.title)) }));
}

/** Exact match on the normalized name (or the ticker, when the name is a ticker). Never fuzzy: a wrong match would misstate revenue. */
export function matchSecCompany(name: string, companies: SecCompany[]): SecCompany | null {
  const n = normalizeCompanyName(name);
  if (n.length < 3) return null;
  return companies.find((c) => c.normalized === n) ?? companies.find((c) => c.ticker.toLowerCase() === name.trim().toLowerCase() && name.trim().length >= 2) ?? null;
}

export interface SecRevenue { cik: number; entity: string | null; concept: string; fiscalYear: number | null; revenueUsd: number | null; filed: string | null; form: string | null; accession: string | null }

export function parseSecRevenue(json: unknown, cik: number, concept: string): SecRevenue {
  const j = (json ?? {}) as { entityName?: string; units?: { USD?: { val?: number; fy?: number; fp?: string; form?: string; filed?: string; accn?: string; start?: string; end?: string }[] } };
  const facts = (j.units?.USD ?? []).filter((f) => f.form === "10-K" && f.fp === "FY" && typeof f.val === "number" && f.start && f.end
    // A full year only (not a quarter reported on the 10-K).
    && (new Date(f.end).getTime() - new Date(f.start).getTime()) / 86_400_000 > 330);
  facts.sort((a, b) => (b.end ?? "").localeCompare(a.end ?? "") || (b.filed ?? "").localeCompare(a.filed ?? ""));
  const f = facts[0];
  return { cik, entity: j.entityName ?? null, concept, fiscalYear: f?.end ? Number(f.end.slice(0, 4)) : null, revenueUsd: f?.val ?? null, filed: f?.filed ?? null, form: f?.form ?? null, accession: f?.accn ?? null };
}

// ---------------------------------------------------------------------------
// Federal Register
// ---------------------------------------------------------------------------
export interface RegulatoryActivity { phrase: string; documents: number | null; since: string; recent: { title: string; type: string; date: string; url: string }[] }

export function federalRegisterCountUrl(phrase: string, since: string): string {
  const q = new URLSearchParams();
  q.set("conditions[term]", `"${phrase.replace(/"/g, "")}"`);
  q.set("conditions[publication_date][gte]", since);
  for (const t of ["RULE", "PRORULE", "NOTICE"]) q.append("conditions[type][]", t);
  q.set("order", "newest");
  q.set("per_page", "5");
  for (const f of ["title", "type", "publication_date", "html_url"]) q.append("fields[]", f);
  return `https://www.federalregister.gov/api/v1/documents.json?${q.toString()}`;
}

export function parseFederalRegisterCount(json: unknown, phrase: string, since: string): RegulatoryActivity {
  const j = (json ?? {}) as { count?: number; results?: { title?: string; type?: string; publication_date?: string; html_url?: string }[] };
  return {
    phrase, since, documents: typeof j.count === "number" ? j.count : null,
    recent: (j.results ?? []).filter((r) => r.title && r.html_url?.startsWith("https://www.federalregister.gov/")).slice(0, 5)
      .map((r) => ({ title: String(r.title).slice(0, 300), type: String(r.type ?? ""), date: String(r.publication_date ?? ""), url: String(r.html_url) })),
  };
}
