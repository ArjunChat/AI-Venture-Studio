/**
 * Continuous discovery — architecture for Stage C (pure; NOTHING here runs a
 * schedule or reaches the public internet).
 *
 * A source connector wraps the existing research interfaces (SearchProvider +
 * PageRetriever in src/lib/research) with what continuous discovery needs:
 * operational status, terms, cadence and reliability. Only connectors that
 * exist and are tested are "operational"; external ones are listed so the UI
 * is honest about what is NOT running.
 */
export type ConnectorStatus = "operational" | "limited" | "not_implemented";
export type ConnectorKind = "internal" | "seed_url" | "simulated" | "search_api" | "feed" | "community" | "registry";

export interface SourceConnectorSpec {
  id: string;
  label: string;
  kind: ConnectorKind;
  status: ConnectorStatus;
  /** Why it has this status — shown verbatim in the UI. */
  statusReason: string;
  paid: boolean;
  requiresNetwork: boolean;
  /** Baseline reliability before any track record (0..1). */
  baseReliability: number;
  /** Research provider ids it is backed by (src/lib/research/providers). */
  backedBy: string[];
}

export const CONNECTORS: readonly SourceConnectorSpec[] = Object.freeze([
  { id: "internal_evidence", label: "Internal evidence", kind: "internal", status: "operational", statusReason: "Reads evidence already recorded in VentureOS.", paid: false, requiresNetwork: false, baseReliability: 0.7, backedBy: ["internal_evidence"] },
  { id: "seed_urls", label: "Listed URLs", kind: "seed_url", status: "limited", statusReason: "Fetches only URLs a person lists, respecting robots.txt; no crawling or search.", paid: false, requiresNetwork: true, baseReliability: 0.5, backedBy: ["seed_urls"] },
  { id: "simulated", label: "Simulated corpus", kind: "simulated", status: "operational", statusReason: "Test fixtures only. Never evidence.", paid: false, requiresNetwork: false, baseReliability: 0, backedBy: ["simulated"] },
  { id: "web_search", label: "Web search API", kind: "search_api", status: "not_implemented", statusReason: "Not implemented. Needs an approved provider, its terms, an API key and a budget.", paid: true, requiresNetwork: true, baseReliability: 0.4, backedBy: [] },
  { id: "news_feeds", label: "News and RSS feeds", kind: "feed", status: "not_implemented", statusReason: "Not implemented. Needs a feed list, terms review and a fetch schedule.", paid: false, requiresNetwork: true, baseReliability: 0.5, backedBy: [] },
  { id: "community_forums", label: "Community forums", kind: "community", status: "not_implemented", statusReason: "Not implemented. Needs per-site terms review and API access.", paid: false, requiresNetwork: true, baseReliability: 0.35, backedBy: [] },
  { id: "public_registries", label: "Public registries and filings", kind: "registry", status: "not_implemented", statusReason: "Not implemented. Needs per-registry adapters and terms review.", paid: false, requiresNetwork: true, baseReliability: 0.8, backedBy: [] },
] satisfies SourceConnectorSpec[]);

export const connector = (id: string) => CONNECTORS.find((c) => c.id === id);
/** Simulated material is test data: it can never feed continuous discovery. */
export const DISCOVERY_CAPABLE = CONNECTORS.filter((c) => c.status !== "not_implemented" && c.kind !== "simulated").map((c) => c.id);

// ---------------------------------------------------------------------------
// Scheduled discovery jobs (definitions only — no scheduler runs them yet)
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
  { key: "scan_web", label: "Scan the web for problems", connectors: ["web_search", "news_feeds", "community_forums"], cadence: "daily", staleAfterDays: 14, maxItemsPerRun: 200 },
]);

/** Whether a job could run today: every connector it needs must be implemented. */
export function jobReadiness(job: DiscoveryJobDefinition): { runnable: boolean; blockedBy: string[] } {
  const blockedBy = job.connectors.filter((id) => { const c = connector(id); return !c || c.status === "not_implemented" || c.kind === "simulated"; });
  return { runnable: blockedBy.length === 0, blockedBy };
}
