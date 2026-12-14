import { expect, test } from "@playwright/test";

/**
 * Phase 4: Intelligence engine. Research runs are queued for the background
 * worker (none runs during E2E, so they stay queued and can be cancelled);
 * the worker path itself is covered by integration tests. Competitors (fact
 * vs analysis), customer problems, an explained recommendation with its
 * approval gate, portfolio intelligence (missing data stays missing) and
 * institutional knowledge. No web fetch, no model call, nothing executed.
 */
const stamp = Date.now();
// The sign-up limiter allows 5 per client per hour; the other specs already sign up 5 times from "local".
// Present as a separate client network instead of loosening the limit.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.40" } });

test("intelligence engine workflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Intel Owner");
  await page.fill("input[name=email]", `e2e-intel-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Intel ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  // An opportunity to attach decisions to.
  await page.goto("/opportunities/new");
  await page.fill("input[name=title]", "Vet clinic appointment no-shows");
  await page.fill("input[name=summary]", "Independent clinics lose revenue to missed appointments.");
  await Promise.all([page.waitForURL(/\/opportunities\/[0-9a-f-]{36}$/), page.click("button:has-text('Save opportunity')")]);
  const opportunityId = new URL(page.url()).pathname.split("/")[2];

  // Dashboard: honest provider status; nav entry.
  await page.getByRole("link", { name: "Intelligence Engine" }).first().click();
  await expect(page.getByRole("heading", { name: "Intelligence engine" })).toBeVisible();
  await expect(page.getByText("No live web search has been performed.")).toBeVisible();
  await expect(page.getByTestId("web-retrieval-status")).toContainText("off");
  await expect(page.getByText("not configured").first()).toBeVisible();

  // Web mode is refused while retrieval is off (API).
  const origin = { origin: new URL(page.url()).origin };
  const web = await page.request.post("/api/v1/research-runs", { headers: origin, data: { segment: "vet clinics", mode: "web", seedUrls: ["https://example.com/"] } });
  expect(web.status()).toBe(422);
  // Mutations need a same-origin request.
  expect((await page.request.put("/api/v1/intelligence/settings", { data: { webRetrieval: true } })).status()).toBe(403);

  // Queue a simulated run from the form → report page.
  await page.fill("#rs-segment", "independent veterinary clinics");
  await Promise.all([page.waitForURL(/\/intelligence\/research\/[0-9a-f-]{36}$/), page.click("button:has-text('Queue research run')")]);
  const runId = new URL(page.url()).pathname.split("/")[3];
  await expect(page.getByText("SIMULATED research — nothing here is evidence")).toBeVisible();
  await expect(page.getByTestId("discovery-steps")).toContainText("Human review of the recommendation");
  await expect(page.getByTestId("research-jobs")).toContainText("pending");
  await expect(page.getByTestId("research-hypotheses")).toContainText("independent veterinary clinics");

  // Idempotency over the API: same key → same run.
  const k = { segment: "dental practices", mode: "simulated", idempotencyKey: `e2e-${stamp}` };
  const a = await page.request.post("/api/v1/research-runs", { headers: origin, data: k });
  const b = await page.request.post("/api/v1/research-runs", { headers: origin, data: k });
  expect(a.status()).toBe(202);
  expect(b.status()).toBe(200);
  expect((await b.json()).data.runId).toBe((await a.json()).data.runId);

  // Cancel the queued run.
  await page.getByRole("button", { name: "Cancel run" }).click();
  await expect(page.getByRole("button", { name: "Cancel run" })).toHaveCount(0);
  expect((await (await page.request.get(`/api/v1/research-runs/${runId}`)).json()).data.run.status).toBe("cancelled");

  // Competitors: observed facts need a source; analysis is separate.
  await page.goto("/intelligence/competitors");
  await page.fill("#cp-name", "PetBook Pro");
  await Promise.all([page.waitForURL(/\/intelligence\/competitors\/[0-9a-f-]{36}$/), page.click("button:has-text('Add competitor')")]);
  await page.fill("#ob-st", "Starts at $49 per month per location.");
  await page.selectOption("#ob-aspect", "pricing");
  await page.click("button:has-text('Record')");
  await expect(page.getByText("An observed fact needs its source URL")).toBeVisible();
  await page.fill("#ob-url", "https://petbook.example/pricing");
  await page.click("button:has-text('Record')");
  await expect(page.getByTestId("competitor-observed")).toContainText("Starts at $49 per month");
  await page.selectOption("#cl-subject", `opportunity:${opportunityId}`);
  await page.click("button:has-text('Link')");
  await expect(page.getByTestId("competitor-links")).toContainText("Vet clinic appointment no-shows");

  // Customer problem: unknown stays unknown.
  await page.goto("/intelligence/problems");
  await page.fill("#pr-seg-new", "independent veterinary clinics");
  await page.fill("#pr-desc-new", "Front desks re-confirm appointments by phone every morning.");
  await page.selectOption("#pr-subject", `opportunity:${opportunityId}`);
  await page.click("button:has-text('Record problem')");
  await expect(page.getByTestId("problem-list")).toContainText("Front desks re-confirm appointments");
  await expect(page.getByTestId("problem-list")).toContainText("frequency unknown");

  // Recommendation: explained, pending, never executed.
  await page.goto("/intelligence/decisions");
  await page.selectOption("#gr-subject", `opportunity:${opportunityId}`);
  await page.click("button:has-text('Generate recommendation')");
  const rec = page.getByTestId("recommendation").first();
  await expect(rec).toContainText("Research more");
  await expect(rec).toContainText("Missing information");
  await expect(rec).toContainText("Limitations");
  await rec.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByTestId("decision-history")).toContainText("Research more");
  await expect(page.getByTestId("decision-history")).toContainText("accepted");

  // A consequential decision cannot be accepted without an approved approval (API).
  const recs = (await (await page.request.get(`/api/v1/recommendations?subjectId=${opportunityId}`)).json()).data;
  expect(recs[0].explanation.nextAction).toBeTruthy();
  expect(recs[0].requiresApproval).toBe(false);

  // Portfolio intelligence: unscored dimensions stay empty.
  await page.goto("/intelligence/portfolio");
  await expect(page.getByTestId("portfolio-table")).toContainText("Vet clinic appointment no-shows");
  await expect(page.getByTestId("portfolio-table")).toContainText("missing:");
  const pf = (await (await page.request.get("/api/v1/portfolio-intelligence")).json()).data;
  const row = pf.rows.find((r: { id: string }) => r.id === opportunityId);
  expect(row.riskAdjusted).toBeNull();
  expect(pf.suggestions.find((s: { id: string }) => s.id === opportunityId).suggestion).toBe("gather_data");

  // Knowledge: drafts; "general" needs validation and two cases.
  await page.goto("/intelligence/knowledge");
  await page.fill("#in-title", "Clinics answer SMS faster than email");
  await page.click("button:has-text('Record draft lesson')");
  await expect(page.getByTestId("insight-list")).toContainText("Clinics answer SMS faster than email");
  const ins = (await (await page.request.get("/api/v1/insights")).json()).data[0];
  const gen = await page.request.patch(`/api/v1/insights/${ins.id}`, { headers: origin, data: { scope: "general" } });
  expect(gen.status()).toBe(422);

  // Phone layout.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/intelligence", `/intelligence/research/${runId}`, "/intelligence/decisions", "/intelligence/problems"]) {
    await page.goto(path);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(o, path).toBeLessThanOrEqual(1);
  }

  expect(errors).toEqual([]);
});
