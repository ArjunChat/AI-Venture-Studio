/**
 * Continuous discovery: the connector registry (pure).
 *
 * A connector is one public source with everything continuous discovery needs
 * to use it honestly: who publishes it, which hosts it may reach, the licence
 * and usage terms, the rate limit we keep to, how content is extracted, what
 * makes it unreliable, and its operational status.
 *
 *   operational          implemented AND tested against the real public endpoint
 *                        (`liveCheck` records when and what was observed)
 *   limited              implemented; reaches only what a person lists
 *   needs_configuration  implemented or specified, but needs a key or setting
 *                        that requires an external account (your approval)
 *   blocked              the source's own access rules (robots.txt, terms,
 *                        authentication) do not permit automated retrieval
 *   not_implemented      no adapter exists
 *
 * Nothing here performs I/O. Adapters live in ./adapters, the fetcher in
 * ./fetcher. A status other than "operational"/"limited" can never be
 * scheduled.
 */
export type ConnectorStatus = "operational" | "limited" | "needs_configuration" | "blocked" | "not_implemented";
export type ConnectorKind = "internal" | "seed_url" | "simulated" | "search_api" | "feed" | "community" | "registry" | "government" | "developer" | "complaints" | "procurement" | "web_pages";
export type SourceType = "regulatory_document" | "company_filing" | "issue_discussion" | "community_discussion" | "consumer_complaint" | "federal_award" | "developer_question"
  | "feed_item" | "web_page" | "statistics" | "job_posting" | "product_review" | "internal_evidence" | "simulated";

export interface ConfigField { key: "terms" | "urls" | "forms" | "site"; label: string; required: boolean; max: number; help: string }

export interface SourceConnectorSpec {
  id: string;
  label: string;
  kind: ConnectorKind;
  status: ConnectorStatus;
  /** Why it has this status: shown verbatim in the UI. */
  statusReason: string;
  /** Source identity: who publishes the data. */
  publisher: string;
  sourceType: SourceType;
  /** Hosts the fetcher may contact for this connector. Empty = only URLs a person listed (each fully checked). */
  hosts: string[];
  docsUrl: string | null;
  license: string;
  /** Usage restrictions we follow. */
  terms: string;
  /** The rate we keep to, per host (stricter than the publisher's limit). */
  rateLimit: { requestsPerMinute: number; publisherLimit: string };
  minCadenceMinutes: number;
  defaultCadenceMinutes: number;
  extractionMethod: string;
  /** What makes this source unreliable as evidence. */
  limitations: string[];
  paid: boolean;
  requiresNetwork: boolean;
  /** Baseline reliability before any track record (0..1). */
  baseReliability: number;
  /** Research provider ids it is backed by (src/lib/research/providers), if any. */
  backedBy: string[];
  config: ConfigField[];
  /** Optional server environment variables (never secrets in the browser). */
  env: { name: string; purpose: string; required: boolean }[];
  /** The live check that justifies "operational" (null until one was run). */
  liveCheck: { checkedOn: string; endpoint: string; observed: string } | null;
}

const TERMS: ConfigField = { key: "terms", label: "Search terms", required: true, max: 5, help: "One per line. Each term is one request per run." };
const URLS: ConfigField = { key: "urls", label: "URLs", required: true, max: 20, help: "One public https URL per line. Only these are fetched; nothing is crawled." };

export const CONNECTORS: readonly SourceConnectorSpec[] = Object.freeze([
  // --- Government and regulatory --------------------------------------------
  {
    id: "federal_register", label: "Federal Register", kind: "government", status: "operational",
    statusReason: "Public JSON API, no key. Searches proposed rules, rules and notices by term.",
    publisher: "Office of the Federal Register (NARA) and the US Government Publishing Office", sourceType: "regulatory_document",
    hosts: ["www.federalregister.gov"], docsUrl: "https://www.federalregister.gov/developers/documentation/api/v1",
    license: "US government work: public domain (17 U.S.C. 105)", terms: "No key; programmatic use is invited by the API documentation. Search pages disallowed in robots.txt are not used.",
    rateLimit: { requestsPerMinute: 30, publisherLimit: "No published limit; we keep to 30/min" }, minCadenceMinutes: 60, defaultCadenceMinutes: 1440,
    extractionMethod: "JSON fields (title, abstract, agencies, type, publication date); sentences from the abstract", baseReliability: 0.85,
    limitations: ["Abstracts summarise the document; the full text is not retrieved", "A rule creates obligations; it does not prove that anyone will pay for a solution"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS], env: [], liveCheck: null,
  },
  {
    id: "sec_edgar_fts", label: "SEC EDGAR full-text search", kind: "registry", status: "operational",
    statusReason: "Public JSON endpoint of EDGAR full-text search, no key. Finds filings (default 10-K) that use a phrase.",
    publisher: "US Securities and Exchange Commission", sourceType: "company_filing",
    hosts: ["efts.sec.gov"], docsUrl: "https://www.sec.gov/os/accessing-edgar-data",
    license: "US government work: public domain. Filings are the filers' statements.",
    terms: "SEC fair-access policy: at most 10 requests/second and a User-Agent that declares the tool. Set SEC_EDGAR_USER_AGENT to your organization name and a contact address.",
    rateLimit: { requestsPerMinute: 20, publisherLimit: "10 requests/second" }, minCadenceMinutes: 360, defaultCadenceMinutes: 10080,
    extractionMethod: "Search metadata only (company, form, filing date, matched phrase); the filing text is not downloaded", baseReliability: 0.8,
    limitations: ["Only proves the phrase appears in a filing; the passage and its context are not retrieved", "Large public companies only; says nothing about small businesses"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS, { key: "forms", label: "Form types", required: false, max: 3, help: "Default 10-K" }],
    env: [{ name: "SEC_EDGAR_USER_AGENT", purpose: "Declared User-Agent (organization and contact) required by the SEC fair-access policy", required: false }], liveCheck: null,
  },
  {
    id: "usaspending_awards", label: "USAspending federal awards", kind: "procurement", status: "operational",
    statusReason: "Public JSON API, no key. Federal contract awards matching a keyword: evidence of existing spending.",
    publisher: "US Department of the Treasury (USAspending.gov)", sourceType: "federal_award",
    hosts: ["api.usaspending.gov"], docsUrl: "https://api.usaspending.gov/docs/endpoints",
    license: "US government data: public domain", terms: "No key. Award descriptions can name government staff; contact details are redacted before storage.",
    rateLimit: { requestsPerMinute: 20, publisherLimit: "No published limit; we keep to 20/min" }, minCadenceMinutes: 360, defaultCadenceMinutes: 10080,
    extractionMethod: "JSON fields (recipient, agency, amount, start date, description)", baseReliability: 0.85,
    limitations: ["Government buyers only; private-sector demand is not shown", "Keyword match on free-text descriptions; awards may be unrelated"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS], env: [], liveCheck: null,
  },
  {
    id: "census_cbp", label: "US Census (County Business Patterns)", kind: "government", status: "needs_configuration",
    statusReason: "api.census.gov now requires an API key (requests without one are redirected to a missing-key page). Getting a key means registering an external account: not done without your approval.",
    publisher: "US Census Bureau", sourceType: "statistics", hosts: ["api.census.gov"], docsUrl: "https://www.census.gov/data/developers.html",
    license: "US government data: public domain", terms: "Free key required.", rateLimit: { requestsPerMinute: 10, publisherLimit: "500/day without a key (keyless access now refused)" },
    minCadenceMinutes: 10080, defaultCadenceMinutes: 43200, extractionMethod: "Not implemented", baseReliability: 0.9,
    limitations: ["Establishment counts, not demand"], paid: false, requiresNetwork: true, backedBy: [], config: [], env: [{ name: "CENSUS_API_KEY", purpose: "Census API key", required: true }], liveCheck: null,
  },
  {
    id: "bls_timeseries", label: "Bureau of Labor Statistics", kind: "government", status: "blocked",
    statusReason: "api.bls.gov/robots.txt disallows all paths for every user agent (checked 2026-12-22). We do not bypass robots.txt.",
    publisher: "US Bureau of Labor Statistics", sourceType: "statistics", hosts: ["api.bls.gov"], docsUrl: "https://www.bls.gov/developers/",
    license: "US government data: public domain", terms: "robots.txt: Disallow /", rateLimit: { requestsPerMinute: 0, publisherLimit: "25/day keyless" },
    minCadenceMinutes: 10080, defaultCadenceMinutes: 43200, extractionMethod: "Not implemented", baseReliability: 0.9,
    limitations: ["Employment statistics, not demand"], paid: false, requiresNetwork: true, backedBy: [], config: [], env: [], liveCheck: null,
  },
  {
    id: "regulations_gov", label: "Regulations.gov", kind: "government", status: "needs_configuration",
    statusReason: "Requires an api.data.gov key. The shared DEMO_KEY is for trying the API, not for scheduled use. A key means registering an external account.",
    publisher: "US General Services Administration (eRulemaking)", sourceType: "regulatory_document", hosts: ["api.regulations.gov"], docsUrl: "https://open.gsa.gov/api/regulationsgov/",
    license: "US government data; public comments are the commenters' text", terms: "api.data.gov key required", rateLimit: { requestsPerMinute: 10, publisherLimit: "1,000/hour per key" },
    minCadenceMinutes: 1440, defaultCadenceMinutes: 10080, extractionMethod: "Not implemented", baseReliability: 0.8,
    limitations: ["Comments are opinions, often coordinated campaigns"], paid: false, requiresNetwork: true, backedBy: [], config: [], env: [{ name: "REGULATIONS_GOV_API_KEY", purpose: "api.data.gov key", required: true }], liveCheck: null,
  },
  {
    id: "sam_gov_opportunities", label: "SAM.gov contract opportunities (SBA / procurement)", kind: "procurement", status: "needs_configuration",
    statusReason: "Requires a SAM.gov account and API key. Not created without your approval.",
    publisher: "US General Services Administration", sourceType: "federal_award", hosts: ["api.sam.gov"], docsUrl: "https://open.gsa.gov/api/get-opportunities-public-api/",
    license: "US government data", terms: "Account and key required", rateLimit: { requestsPerMinute: 5, publisherLimit: "Key-based daily quota" },
    minCadenceMinutes: 1440, defaultCadenceMinutes: 10080, extractionMethod: "Not implemented", baseReliability: 0.8,
    limitations: ["Government buyers only"], paid: false, requiresNetwork: true, backedBy: [], config: [], env: [{ name: "SAM_GOV_API_KEY", purpose: "SAM.gov key", required: true }], liveCheck: null,
  },
  // --- Technology and business ------------------------------------------------
  {
    id: "github_issues", label: "GitHub public issues", kind: "developer", status: "operational",
    statusReason: "Public REST search API without a token (10 searches/minute). Public issues only.",
    publisher: "GitHub, Inc. (content written by repository users)", sourceType: "issue_discussion",
    hosts: ["api.github.com"], docsUrl: "https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests",
    license: "Each repository's own licence; issue text is quoted briefly with a link", terms: "GitHub API terms; unauthenticated search limit 10 requests/minute. Author names are not stored.",
    rateLimit: { requestsPerMinute: 6, publisherLimit: "10 search requests/minute unauthenticated" }, minCadenceMinutes: 60, defaultCadenceMinutes: 1440,
    extractionMethod: "JSON fields (title, body, repository, comments, reactions); sentences from title and body", baseReliability: 0.45,
    limitations: ["Feature requests from developers, not buyers", "Popular repositories dominate", "One repository is one source, however many issues it has"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS], env: [], liveCheck: null,
  },
  {
    id: "rss_feeds", label: "RSS and Atom feeds", kind: "feed", status: "limited",
    statusReason: "Fetches only the feeds a person lists (industry publications, changelogs), honouring robots.txt. No discovery of new feeds.",
    publisher: "Each feed's publisher", sourceType: "feed_item", hosts: [], docsUrl: null,
    license: "Each publisher's own terms; we store the title, a short summary and the link", terms: "Only feeds a person lists; robots.txt honoured; at most one request per feed per run.",
    rateLimit: { requestsPerMinute: 10, publisherLimit: "Per publisher" }, minCadenceMinutes: 60, defaultCadenceMinutes: 1440,
    extractionMethod: "RSS 2.0 / Atom items (title, summary, link, date); sentences from the summary", baseReliability: 0.55,
    limitations: ["Summaries are short and promotional", "Feed choice biases what is found"],
    paid: false, requiresNetwork: true, backedBy: [], config: [{ ...URLS, label: "Feed URLs" }], env: [], liveCheck: null,
  },
  {
    id: "public_web_pages", label: "Public company pages, docs and changelogs", kind: "web_pages", status: "limited",
    statusReason: "Fetches only the pages a person lists (company websites, product documentation, changelogs), honouring robots.txt. Uses the Phase 4 page retriever.",
    publisher: "Each website's owner", sourceType: "web_page", hosts: [], docsUrl: null,
    license: "Each website's own terms; we store extracted sentences and the link", terms: "Only listed pages; robots.txt honoured; sites that prohibit automated access must not be listed.",
    rateLimit: { requestsPerMinute: 20, publisherLimit: "Per site" }, minCadenceMinutes: 360, defaultCadenceMinutes: 10080,
    extractionMethod: "HTML to text; sentences with problem, pricing or change cues", baseReliability: 0.5,
    limitations: ["Vendors describe themselves favourably", "Pages change; the stored hash shows which version was read"],
    paid: false, requiresNetwork: true, backedBy: ["seed_urls"], config: [URLS], env: [], liveCheck: null,
  },
  // --- Market and problem discovery -------------------------------------------
  {
    id: "hacker_news", label: "Hacker News (Algolia search API)", kind: "community", status: "operational",
    statusReason: "Public search API for Hacker News stories and comments, no key.",
    publisher: "Y Combinator (Hacker News), search by Algolia (content written by users)", sourceType: "community_discussion",
    hosts: ["hn.algolia.com"], docsUrl: "https://hn.algolia.com/api",
    license: "Content belongs to its authors; quoted briefly with a link", terms: "Public API, no key. Author names are not stored.",
    rateLimit: { requestsPerMinute: 30, publisherLimit: "10,000 requests/hour per IP" }, minCadenceMinutes: 60, defaultCadenceMinutes: 1440,
    extractionMethod: "JSON fields (title, comment or story text, points); sentences from the text", baseReliability: 0.35,
    limitations: ["Tech-industry audience; not representative of most buyers", "Anecdotes; one person can post many comments"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS], env: [], liveCheck: null,
  },
  {
    id: "stack_exchange", label: "Stack Exchange questions", kind: "community", status: "operational",
    statusReason: "Public API without a key (300 requests/day per IP). Questions with body, CC BY-SA.",
    publisher: "Stack Exchange, Inc. (content written by users)", sourceType: "developer_question",
    hosts: ["api.stackexchange.com"], docsUrl: "https://api.stackexchange.com/docs",
    license: "CC BY-SA 4.0: attribution by link is kept with every item", terms: "Keyless quota 300 requests/day per IP; we make one request per term per run.",
    rateLimit: { requestsPerMinute: 10, publisherLimit: "300/day keyless; 30/second" }, minCadenceMinutes: 360, defaultCadenceMinutes: 1440,
    extractionMethod: "JSON fields (title, body, tags, score, views); sentences from title and body", baseReliability: 0.4,
    limitations: ["Implementation problems of developers, not buying intent", "Default site is Stack Overflow"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS, { key: "site", label: "Site", required: false, max: 1, help: "Default stackoverflow" }], env: [], liveCheck: null,
  },
  {
    id: "cfpb_complaints", label: "CFPB consumer complaint database", kind: "complaints", status: "operational",
    statusReason: "Public API, no key, CC0. Complaints about financial products with consumer narratives (published with the consumer's consent, personal data scrubbed by the CFPB).",
    publisher: "Consumer Financial Protection Bureau", sourceType: "consumer_complaint",
    hosts: ["www.consumerfinance.gov"], docsUrl: "https://cfpb.github.io/api/ccdb/",
    license: "CC0 (public domain dedication)", terms: "The CFPB does not verify complaints; the database is not a statistical sample.",
    rateLimit: { requestsPerMinute: 20, publisherLimit: "No published limit; we keep to 20/min" }, minCadenceMinutes: 360, defaultCadenceMinutes: 1440,
    extractionMethod: "JSON fields (product, issue, sub-issue, company, date, narrative); sentences from the narrative", baseReliability: 0.6,
    limitations: ["Complaints are unverified accounts", "Consumer financial products only; not a sample of all customers"],
    paid: false, requiresNetwork: true, backedBy: [], config: [TERMS], env: [], liveCheck: null,
  },
  {
    id: "reddit", label: "Reddit", kind: "community", status: "blocked",
    statusReason: "Unauthenticated JSON requests are refused (HTTP 403, checked 2026-12-22) and the Data API requires a registered OAuth app and acceptance of its terms.",
    publisher: "Reddit, Inc.", sourceType: "community_discussion", hosts: [], docsUrl: "https://support.reddithelp.com/hc/en-us/articles/16160319875092",
    license: "Reddit terms", terms: "OAuth app and terms acceptance required", rateLimit: { requestsPerMinute: 0, publisherLimit: "OAuth only" },
    minCadenceMinutes: 1440, defaultCadenceMinutes: 1440, extractionMethod: "Not implemented", baseReliability: 0.3,
    limitations: [], paid: false, requiresNetwork: true, backedBy: [], config: [], env: [], liveCheck: null,
  },
  {
    id: "product_reviews", label: "Product review sites", kind: "community", status: "blocked",
    statusReason: "Major review sites prohibit automated collection in their terms, and their APIs are partner-only or paid. Not scraped.",
    publisher: "Various", sourceType: "product_review", hosts: [], docsUrl: null, license: "Proprietary", terms: "Automated access prohibited",
    rateLimit: { requestsPerMinute: 0, publisherLimit: "n/a" }, minCadenceMinutes: 1440, defaultCadenceMinutes: 1440, extractionMethod: "Not implemented", baseReliability: 0.4,
    limitations: [], paid: true, requiresNetwork: true, backedBy: [], config: [], env: [], liveCheck: null,
  },
  {
    id: "job_postings", label: "Job postings and hiring trends", kind: "community", status: "blocked",
    statusReason: "No free public source permits it: remotive.com/robots.txt disallows /api/* (checked 2026-12-22); other job boards need partner keys or prohibit automated access.",
    publisher: "Various", sourceType: "job_posting", hosts: [], docsUrl: null, license: "Proprietary", terms: "Not permitted without an agreement",
    rateLimit: { requestsPerMinute: 0, publisherLimit: "n/a" }, minCadenceMinutes: 1440, defaultCadenceMinutes: 1440, extractionMethod: "Not implemented", baseReliability: 0.5,
    limitations: ["Hiring-change signals cannot be produced until a permitted source exists"], paid: false, requiresNetwork: true, backedBy: [], config: [], env: [], liveCheck: null,
  },
  {
    id: "web_search", label: "Web search API", kind: "search_api", status: "not_implemented",
    statusReason: "Not implemented. Search APIs are paid or need an account; that needs your approval and a budget.",
    publisher: "n/a", sourceType: "web_page", hosts: [], docsUrl: null, license: "n/a", terms: "n/a", rateLimit: { requestsPerMinute: 0, publisherLimit: "n/a" },
    minCadenceMinutes: 1440, defaultCadenceMinutes: 1440, extractionMethod: "Not implemented", baseReliability: 0.4, limitations: [], paid: true, requiresNetwork: true, backedBy: [], config: [], env: [], liveCheck: null,
  },
  // --- Internal / test --------------------------------------------------------
  {
    id: "internal_evidence", label: "Internal evidence", kind: "internal", status: "operational", statusReason: "Reads evidence already recorded in VentureOS.",
    publisher: "Your organization", sourceType: "internal_evidence", hosts: [], docsUrl: null, license: "Your data", terms: "n/a", rateLimit: { requestsPerMinute: 0, publisherLimit: "n/a" },
    minCadenceMinutes: 60, defaultCadenceMinutes: 1440, extractionMethod: "Recorded fields", baseReliability: 0.7, limitations: [], paid: false, requiresNetwork: false,
    backedBy: ["internal_evidence"], config: [], env: [], liveCheck: null,
  },
  {
    id: "seed_urls", label: "Listed URLs (research runs)", kind: "seed_url", status: "limited", statusReason: "Fetches only URLs a person lists, respecting robots.txt; no crawling or search.",
    publisher: "Each website's owner", sourceType: "web_page", hosts: [], docsUrl: null, license: "Per site", terms: "robots.txt honoured", rateLimit: { requestsPerMinute: 30, publisherLimit: "Per site" },
    minCadenceMinutes: 360, defaultCadenceMinutes: 10080, extractionMethod: "HTML to text", baseReliability: 0.5, limitations: [], paid: false, requiresNetwork: true,
    backedBy: ["seed_urls"], config: [], env: [], liveCheck: null,
  },
  {
    id: "simulated", label: "Simulated corpus", kind: "simulated", status: "operational", statusReason: "Test fixtures only. Never evidence and never scheduled.",
    publisher: "VentureOS test fixtures", sourceType: "simulated", hosts: [], docsUrl: null, license: "n/a", terms: "n/a", rateLimit: { requestsPerMinute: 0, publisherLimit: "n/a" },
    minCadenceMinutes: 60, defaultCadenceMinutes: 1440, extractionMethod: "Fixtures", baseReliability: 0, limitations: ["Invented"], paid: false, requiresNetwork: false,
    backedBy: ["simulated"], config: [], env: [], liveCheck: null,
  },
] satisfies SourceConnectorSpec[]);

export const connector = (id: string) => CONNECTORS.find((c) => c.id === id);

/** Connectors a discovery source may be configured with: public, implemented, free and permitted. */
export const SCHEDULABLE_CONNECTORS = CONNECTORS.filter((c) => (c.status === "operational" || c.status === "limited") && !c.paid && c.requiresNetwork && c.kind !== "seed_url").map((c) => c.id);
export const isSchedulable = (id: string) => SCHEDULABLE_CONNECTORS.includes(id);

/** Simulated material is test data: it can never feed continuous discovery. */
export const DISCOVERY_CAPABLE = CONNECTORS.filter((c) => (c.status === "operational" || c.status === "limited") && c.kind !== "simulated").map((c) => c.id);

// ---------------------------------------------------------------------------
// Discovery job families (summary for the AI and discovery dashboards)
// ---------------------------------------------------------------------------
export interface DiscoveryJobDefinition {
  key: string;
  label: string;
  connectors: string[];
  cadence: "hourly" | "daily" | "weekly";
  /** Items older than this are re-fetched by a refresh run. */
  staleAfterDays: number;
  maxItemsPerRun: number;
}

export const DISCOVERY_JOBS: readonly DiscoveryJobDefinition[] = Object.freeze([
  { key: "refresh_internal", label: "Re-cluster internal evidence", connectors: ["internal_evidence"], cadence: "daily", staleAfterDays: 7, maxItemsPerRun: 500 },
  { key: "refresh_seed_urls", label: "Refresh listed URLs", connectors: ["seed_urls"], cadence: "weekly", staleAfterDays: 30, maxItemsPerRun: 50 },
  { key: "scan_public_sources", label: "Scan configured public sources", connectors: ["federal_register", "sec_edgar_fts", "usaspending_awards", "github_issues", "hacker_news", "stack_exchange", "cfpb_complaints", "rss_feeds", "public_web_pages"], cadence: "daily", staleAfterDays: 14, maxItemsPerRun: 200 },
  { key: "scan_web", label: "Search the open web", connectors: ["web_search"], cadence: "daily", staleAfterDays: 14, maxItemsPerRun: 200 },
]);

/** Whether a job could run today: every connector it needs must be implemented and permitted. */
export function jobReadiness(job: DiscoveryJobDefinition): { runnable: boolean; blockedBy: string[] } {
  const blockedBy = job.connectors.filter((id) => { const c = connector(id); return !c || !(c.status === "operational" || c.status === "limited") || c.kind === "simulated"; });
  return { runnable: blockedBy.length === 0, blockedBy };
}
