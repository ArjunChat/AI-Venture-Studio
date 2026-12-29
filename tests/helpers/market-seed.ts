/**
 * Seeds a real candidate through Stage C discovery and Stage D assessment on
 * the worker, with mocked public endpoints (real Census fixture rows; no
 * network). The discussion text is SIMULATED test input, labelled as such.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { setWebRetrieval } from "@/lib/services/research";
import { createSource, listDiscoveryCandidates } from "@/lib/services/discovery";
import { Worker } from "@/lib/worker/worker";
import { resetDiscoverySchedulerForTests, setDiscoveryFetcherForTests } from "@/lib/worker/discovery-handlers";
import { PublicSourceFetcher } from "@/lib/discovery/fetcher";

const fx = (f: string) => readFileSync(path.resolve(import.meta.dirname, "../fixtures/census", f));
function makeZip(name: string, data: Buffer): Buffer {
  const comp = deflateRawSync(data), nm = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nm.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(8, 10);
  cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nm.length, 28); cen.writeUInt32LE(0, 42);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + nm.length, 12); end.writeUInt32LE(30 + nm.length + comp.length, 16);
  return Buffer.concat([local, nm, comp, cen, nm, end]);
}
const ZIPS: Record<string, Buffer> = { "cbp22us.zip": makeZip("cbp22us.txt", fx("cbp22us-sample.csv")), "cbp21us.zip": makeZip("cbp21us.txt", fx("cbp21us-sample.csv")) };
const iso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

export const seedFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (u.pathname === "/robots.txt") return new Response("", { status: 404 });
  if (u.hostname === "hn.algolia.com") return json({ hits: [
    { objectID: "1", author: "a1", comment_text: "As freight brokers we still do load matching by hand with spreadsheets and phone calls; it takes hours every day and we lose loads.", created_at: iso(2), story_title: "Ask HN: load matching" },
    { objectID: "2", author: "a2", comment_text: "Load matching for small freight brokers is manual. We pay $199 per month for LoadMatch and it still misses carriers. We would pay for a better tool.", created_at: iso(3), story_title: "Ask HN: load matching" },
    { objectID: "3", author: "a3", comment_text: "Our dispatchers copy load matching data between three systems; the workaround is a shared Excel sheet. It is frustrating and slow.", created_at: iso(4), story_title: "load matching" },
  ] });
  if (u.hostname === "api.github.com") return json({ items: [
    { id: 11, html_url: "https://github.com/x/loads/issues/1", repository_url: "https://api.github.com/repos/x/loads", title: "Load matching is manual for freight brokers", body: "Brokers have to re-enter every load by hand; it takes hours. LoadMatch does not integrate.", created_at: iso(2), comments: 3, reactions: { total_count: 5 }, labels: [] },
  ] });
  if (u.hostname === "www2.census.gov") {
    const f = u.pathname.split("/").pop()!;
    if (ZIPS[f]) return new Response(new Uint8Array(ZIPS[f]), { status: 200, headers: { "content-type": "application/zip" } });
    if (f === "naics2017.txt") return new Response(new Uint8Array(fx("naics2017-sample.txt")), { status: 200, headers: { "content-type": "text/plain" } });
  }
  if (u.hostname === "api.usaspending.gov" && init?.method === "POST") return json({ results: [{ code: "488510", name: "Freight Transportation Arrangement", amount: 1234567890.4 }] });
  if (u.hostname === "www.federalregister.gov") return json({ count: 4, results: [] });
  if (u.hostname === "www.sec.gov" && u.pathname === "/files/company_tickers.json") return json({ 0: { cik_str: 1, ticker: "ZZZ", title: "Other Co" } });
  return new Response("", { status: 404 });
}) as typeof fetch;

export function newWorker() {
  return new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 30, shutdownGraceMs: 0 } });
}

export async function runUntilIdle(db: PGliteDatabase, w: Worker, maxTicks = 30) {
  for (let i = 0; i < maxTicks; i++) {
    resetDiscoverySchedulerForTests();
    const r = await w.tick();
    await w.drain();
    if (!r.claimed.length && w.running === 0) {
      const n = await db.withService(async (tx) => (await tx.query<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending')`))[0].n);
      if (!n) return;
    }
  }
}

/** Discovery + assessment for one org; returns the candidate id. */
export async function seedAssessedCandidate(db: PGliteDatabase, owner: AuthContext): Promise<{ candidateId: string; worker: Worker }> {
  setDiscoveryFetcherForTests(new PublicSourceFetcher({ fetchImpl: seedFetch, resolve: async () => ["93.184.216.34"], sleep: async () => undefined, isolatedRateLimits: true }));
  await setWebRetrieval(owner, true);
  await createSource(owner, { connectorId: "hacker_news", label: "HN loads", terms: ["load matching"] });
  await createSource(owner, { connectorId: "github_issues", label: "GH loads", terms: ["load matching"] });
  const worker = newWorker();
  await worker.start({ loop: false });
  await runUntilIdle(db, worker);
  const cands = await listDiscoveryCandidates(owner);
  if (cands.length !== 1) throw new Error(`expected one candidate, got ${cands.length}`);
  return { candidateId: cands[0].id, worker };
}
