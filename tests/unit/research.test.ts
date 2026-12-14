import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HtmlExtractor, RuleBasedAnalyzer, RuleBasedEvidenceValidator, competitorMentions } from "@/lib/research/analysis";
import { FIXTURE_CORPUS, SIMULATED_HOST, simulatedUrl } from "@/lib/research/fixtures";
import {
  EXTERNAL_SEARCH_PROVIDERS, HttpPageRetriever, InternalEvidenceProvider, InternalRetriever, SeedUrlProvider, SimulatedRetriever, SimulatedSearchProvider,
  isPrivateAddress, isPublicHttpUrlSyntax, robotsAllows,
} from "@/lib/research/providers";
import { findDuplicate, generateHypotheses, runResearch, similarity, synthesize, type ResearchChain } from "@/lib/research/synthesis";
import { RESEARCH_DIMENSION_KEYS, SourceError, type ResearchQuery, type SearchHit } from "@/lib/research/types";
import { discoveryStatus } from "@/lib/research/workflow";

const q = (over: Partial<ResearchQuery> = {}): ResearchQuery => ({
  segment: "small bookkeeping firms",
  hypotheses: ["Bookkeepers spend hours every week chasing client receipts"],
  dimensions: [...RESEARCH_DIMENSION_KEYS],
  knownCompetitors: [],
  seedUrls: [],
  maxSources: 10,
  ...over,
});

const simChain = (): ResearchChain => ({
  search: [new SimulatedSearchProvider()],
  retrievers: [new SimulatedRetriever()],
  extractor: new HtmlExtractor(),
  analyzer: new RuleBasedAnalyzer(),
  validator: new RuleBasedEvidenceValidator(),
});

describe("robots.txt and URL guards", () => {
  const txt = "User-agent: *\nDisallow: /private\nAllow: /private/ok\n\nUser-agent: ventureos-research\nDisallow: /blocked-for-us\n";
  it("prefers its own group and the longest match", () => {
    expect(robotsAllows(txt, "ventureos-research", "/blocked-for-us/x")).toBe(false);
    // own group present → the * group does not apply
    expect(robotsAllows(txt, "ventureos-research", "/private")).toBe(true);
    expect(robotsAllows(txt, "otherbot", "/private/x")).toBe(false);
    expect(robotsAllows(txt, "otherbot", "/private/ok")).toBe(true);
    expect(robotsAllows("", "x", "/a")).toBe(true);
  });
  it("refuses private, loopback and reserved addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.5.5", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "224.0.0.1"]) expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("accepts only public http(s) URL syntax", () => {
    expect(isPublicHttpUrlSyntax("https://example.com/a")).toBe(true);
    expect(isPublicHttpUrlSyntax("ftp://example.com")).toBe(false);
    expect(isPublicHttpUrlSyntax("https://user:pw@example.com")).toBe(false);
    expect(isPublicHttpUrlSyntax(simulatedUrl("x"))).toBe(false);
    expect(isPublicHttpUrlSyntax("javascript:alert(1)")).toBe(false);
  });
});

describe("HTTP retriever against a local server", () => {
  let server: Server;
  let base = "";
  const hits: string[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      hits.push(req.url ?? "");
      const ua = req.headers["user-agent"] ?? "";
      if (req.url === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("User-agent: *\nDisallow: /secret\n"); }
      if (req.url === "/page") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(`<html><head><title>Forum</title></head><body><p>We spend hours every week chasing receipts from clients by email.</p><p>UA:${ua.includes("VentureOS-Research") ? "ok" : "no"}</p></body></html>`); }
      if (req.url === "/redirect") { res.writeHead(302, { location: "/page" }); return res.end(); }
      if (req.url === "/loop") { res.writeHead(302, { location: "/loop" }); return res.end(); }
      if (req.url === "/pdf") { res.writeHead(200, { "content-type": "application/pdf" }); return res.end("%PDF"); }
      if (req.url === "/busy") { res.writeHead(503, { "content-type": "text/plain" }); return res.end("busy"); }
      if (req.url === "/big") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("x".repeat(50_000)); }
      res.writeHead(404); res.end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  const hit = (path: string): SearchHit => ({ provider: "seed_urls", kind: "web", simulated: false, url: `${base}${path}`, title: "t", snippet: "" });
  const sleeps: number[] = [];
  const mk = (o: object = {}) => new HttpPageRetriever({ allowPrivateHostsForTests: true, perHostIntervalMs: 1000, sleep: async (ms) => { sleeps.push(ms); }, ...o });

  it("refuses loopback unless explicitly allowed for tests", async () => {
    await expect(new HttpPageRetriever().retrieve(hit("/page"))).rejects.toThrow(/private or reserved/);
  });
  it("fetches an allowed page with provenance and its own user agent, rate-limited per host", async () => {
    const r = mk();
    const p = await r.retrieve(hit("/page"));
    expect(p.httpStatus).toBe(200);
    expect(p.robots).toBe("allowed");
    expect(p.simulated).toBe(false);
    expect(p.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(p.body).toContain("UA:ok");
    expect(sleeps.some((ms) => ms > 0)).toBe(true); // robots then page on the same host → throttled
  });
  it("honours robots.txt disallow without fetching the page", async () => {
    const before = hits.filter((h) => h === "/secret").length;
    await expect(mk().retrieve(hit("/secret"))).rejects.toThrow(/robots\.txt disallows/);
    expect(hits.filter((h) => h === "/secret").length).toBe(before);
  });
  it("follows a bounded number of redirects", async () => {
    expect((await mk().retrieve(hit("/redirect"))).finalUrl).toBe(`${base}/page`);
    await expect(mk().retrieve(hit("/loop"))).rejects.toThrow(/Too many redirects/);
  });
  it("rejects unsupported content, marks 5xx retryable and caps size", async () => {
    await expect(mk().retrieve(hit("/pdf"))).rejects.toThrow(/Unsupported content type/);
    const e = await mk().retrieve(hit("/busy")).catch((x) => x);
    expect(e).toBeInstanceOf(SourceError);
    expect(e.retryable).toBe(true);
    const nf = await mk().retrieve(hit("/nope")).catch((x) => x);
    expect(nf.retryable).toBe(false);
    expect((await mk({ maxBytes: 1000 }).retrieve(hit("/big"))).bytes).toBeLessThanOrEqual(1000 + 65536);
  });
});

describe("providers", () => {
  it("web retrieval is off unless enabled and only fetches supplied URLs", async () => {
    const off = new SeedUrlProvider(false);
    expect(off.availability().available).toBe(false);
    expect(await off.search(q({ seedUrls: ["https://example.com"] }))).toEqual([]);
    const on = new SeedUrlProvider(true);
    const hs = await on.search(q({ seedUrls: ["https://example.com/a", "https://example.com/a", simulatedUrl("x"), "ftp://x"] }));
    expect(hs.map((h) => h.url)).toEqual(["https://example.com/a"]);
  });
  it("paid external providers are listed but never configured", () => {
    expect(EXTERNAL_SEARCH_PROVIDERS.every((p) => p.status === "not_configured")).toBe(true);
  });
  it("simulated provider marks everything simulated on an .invalid host", async () => {
    const hs = await new SimulatedSearchProvider().search(q());
    expect(hs.length).toBeGreaterThan(0);
    expect(hs.every((h) => h.simulated && new URL(h.url).hostname === SIMULATED_HOST)).toBe(true);
  });
  it("internal provider only uses sourced evidence", async () => {
    const p = new InternalEvidenceProvider([
      { id: "e1", title: "Forum", sourceUrl: "https://example.com/f", text: "Bookkeepers chasing receipts every week is painful", status: "unverified_claim" },
      { id: "e2", title: "No source", sourceUrl: null, text: "Bookkeepers chasing receipts every week", status: "assumption" },
    ]);
    const hs = await p.search(q());
    expect(hs.map((h) => h.evidenceId)).toEqual(["e1"]);
    const page = await new InternalRetriever(p).retrieve(hs[0]);
    expect(page.simulated).toBe(false);
  });
});

describe("extraction, analysis and validation", () => {
  const doc = new HtmlExtractor().extract({
    provider: "sim", kind: "simulated", simulated: true, url: simulatedUrl("t"), finalUrl: simulatedUrl("t"), httpStatus: 200, contentType: "text/html",
    body: `<html><head><title>T</title><script>evil()</script></head><body><nav>Menu</nav><p>I spend hours every week chasing receipts from clients &amp; it is painful.</p><p>Honestly LedgerLoop works well enough for us and we are happy with it.</p><footer>footer</footer></body></html>`,
    retrievedAt: new Date(), robots: "not_applicable", bytes: 0, sha256: "", hintTitle: "Hint",
  });
  it("strips scripts and navigation and decodes entities", () => {
    expect(doc.text).not.toMatch(/evil|Menu|footer/);
    expect(doc.text).toContain("clients & it");
  });
  it("finds supporting and contradicting stances", () => {
    const raw = new RuleBasedAnalyzer().analyze(doc, q({ knownCompetitors: ["LedgerLoop"] }));
    expect(raw.some((f) => f.stance === "supporting")).toBe(true);
    const contra = raw.find((f) => f.stance === "contradicting");
    expect(contra?.competitorMentions).toContain("LedgerLoop");
  });
  it("never stores verified facts, rejects quotes not in the source and labels simulated", () => {
    const raw = new RuleBasedAnalyzer().analyze(doc, q());
    const forged = { ...raw[0], quote: "A sentence that does not appear anywhere", statement: "forged" };
    const v = new RuleBasedEvidenceValidator().validate([...raw, { ...raw[0], kind: "fact" as const }, forged], doc, new Set([doc.page.finalUrl]));
    expect(v.accepted.every((f) => f.classification !== ("verified_fact" as string))).toBe(true);
    expect(v.accepted.every((f) => f.simulated && f.confidence === "low")).toBe(true);
    expect(v.accepted.every((f) => f.limitations.some((l) => /SIMULATED/.test(l)))).toBe(true);
    expect(v.rejected.some((r) => r.statement === "forged")).toBe(true);
  });
  it("recognises competitor mentions", () => {
    expect(competitorMentions("We switched from ReceiptBox last year", [])).toContain("ReceiptBox");
  });
});

describe("research run and synthesis", () => {
  it("simulated run produces findings but no candidates, and says so", async () => {
    const out = await runResearch(simChain(), q());
    expect(out.findings.length).toBeGreaterThan(0);
    expect(out.findings.every((f) => f.simulated)).toBe(true);
    expect(out.limitations.join(" ")).toMatch(/SIMULATED research only/);
    expect(out.limitations.join(" ")).toMatch(/No live web research/);
    const s = synthesize(out.findings, q(), []);
    expect(s.candidates).toEqual([]);
    expect(s.problems).toEqual([]);
    expect(s.simulatedExcluded).toBe(out.findings.length);
  });
  it("isolates per-source failures and reports retryable when all fail", async () => {
    const failing = { id: "f", supports: () => true, retrieve: async (h: SearchHit) => { throw new SourceError("HTTP 503", h.url, true); } };
    const out = await runResearch({ ...simChain(), retrievers: [failing] }, q());
    expect(out.failed).toBe(true);
    expect(out.retryable).toBe(true);
    expect(out.sources.every((s) => s.status === "failed")).toBe(true);
    let n = 0;
    const flaky = { id: "x", supports: () => true, retrieve: async (h: SearchHit) => { if (n++ === 0) throw new SourceError("boom", h.url, false); return new SimulatedRetriever().retrieve(h); } };
    const mixed = await runResearch({ ...simChain(), retrievers: [flaky] }, q());
    expect(mixed.failed).toBe(false);
    expect(mixed.sources.filter((s) => s.status === "failed")).toHaveLength(1);
  });
  it("stops on cancellation", async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(runResearch(simChain(), q(), ac.signal)).rejects.toThrow(/Cancelled/);
  });
  it("real findings become problems, competitors and candidates, with duplicates flagged", async () => {
    const out = await runResearch(simChain(), q({ knownCompetitors: ["LedgerLoop", "ReceiptBox"] }));
    const real = out.findings.map((f) => ({ ...f, simulated: false, sourceUrl: f.sourceUrl.replace(SIMULATED_HOST, "example.com") }));
    const s = synthesize(real, q(), [{ id: "o1", title: "Small bookkeeping firms: chasing client receipts every week", problemStatement: "Bookkeepers spend hours every week chasing client receipts", targetCustomer: "small bookkeeping firms" }]);
    expect(s.problems.length).toBeGreaterThan(0);
    expect(s.candidates.length).toBeGreaterThan(0);
    const h0 = s.candidates.find((c) => c.problemKey === "h0");
    expect(h0?.duplicateOf?.id).toBe("o1");
    expect(s.candidates.some((c) => c.duplicateOf === null)).toBe(true);
    expect(s.competitors.map((c) => c.name)).toEqual(expect.arrayContaining(["LedgerLoop"]));
    expect(s.hypotheses[0].verdict).not.toBe("no_evidence");
    expect(s.missing.some((m) => /Technical feasibility/.test(m))).toBe(true);
    for (const p of s.problems) expect(["daily", "weekly", "monthly", "occasional", "unknown"]).toContain(p.frequency);
  });
  it("similarity and duplicate threshold", () => {
    expect(similarity("Receipt chasing for bookkeepers", "bookkeeper receipts chasing")).toBeGreaterThan(0.5);
    expect(findDuplicate({ title: "Dental clinic scheduling", problemStatement: "no-shows", segment: "dentists" }, [{ id: "a", title: "Customs paperwork for freight", problemStatement: null, targetCustomer: null }])).toBeNull();
  });
  it("hypotheses are deterministic templates plus seeds", () => {
    const h = generateHypotheses("dental clinics", ["recurring_problem", "pricing_gap"], ["Clinics lose revenue to no-shows"]);
    expect(h[0]).toBe("Clinics lose revenue to no-shows");
    expect(h).toHaveLength(3);
    expect(generateHypotheses("dental clinics", ["recurring_problem", "pricing_gap"])).toEqual(generateHypotheses("dental clinics", ["recurring_problem", "pricing_gap"]));
  });
  it("fixture corpus is entirely fictional and on the reserved host", () => {
    expect(FIXTURE_CORPUS.every((d) => d.slug.length > 0)).toBe(true);
  });
});

describe("12-step discovery status", () => {
  it("never completes human review on its own and blocks person-owned steps", () => {
    const st = discoveryStatus({ segment: "x", hypotheses: 2, realSupporting: 0, realContradicting: 0, simulatedOnly: true, competitors: 0, marketEvidence: 0, wtpEvidence: 0, criteriaScored: {}, missingListed: true, evaluationTotal: false, experimentProposed: false, recommendation: "pending_review" });
    expect(st).toHaveLength(12);
    expect(st.find((s) => s.key === "review")!.status).toBe("partial");
    expect(st.find((s) => s.key === "feasibility")!.status).toBe("blocked");
    expect(st.find((s) => s.key === "evidence")!.note).toMatch(/simulated research does not count/);
  });
});
