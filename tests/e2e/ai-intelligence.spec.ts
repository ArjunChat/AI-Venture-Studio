import { expect, test } from "@playwright/test";

/**
 * AI Intelligence: the $0 budget is visible, a catalog model can be added
 * (it spends nothing and stays refused until priced and enabled), usage
 * limits and routing are configurable, provider status never shows keys,
 * public internet discovery is not claimed, and a mission can be queued with
 * model reasoning. No worker and no model runs during E2E (the gateway is
 * covered by integration tests with mocked providers).
 */
const stamp = Date.now();
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.42" } });

test("AI intelligence", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E AI Owner");
  await page.fill("input[name=email]", `e2e-ai-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E AI ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  await page.getByRole("link", { name: "AI Intelligence" }).first().click();
  await expect(page.getByRole("heading", { name: "AI Intelligence" })).toBeVisible();
  await expect(page.getByTestId("ai-budget")).toContainText("No paid model call can run");
  await expect(page.getByTestId("ai-providers").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("ai-connectors")).toContainText("not implemented");
  await expect(page.getByText("No model in the catalog")).toBeVisible();

  // Add a model: it is disabled and unpriced, so the router refuses it.
  await page.selectOption("#am-provider", "openai_compatible");
  await page.fill("#am-name", "local-e2e-model");
  await page.fill("#am-label", "Local E2E model");
  await page.click("button:has-text('Add model')");
  await expect(page.getByTestId("ai-catalog").locator("li")).toHaveCount(1);
  await expect(page.getByText("Price unknown: refused until priced in Finance")).toBeVisible();
  await page.getByTestId("route-classification").locator("summary").click();
  await expect(page.getByTestId("route-classification")).toContainText("disabled");

  // API: overview, limits, routing preview, CSRF, no secrets.
  const origin = { origin: new URL(page.url()).origin };
  expect((await page.request.post("/api/v1/ai/limits", { headers: origin, data: { scope: "organization", period: "daily", maxCalls: 5 } })).status()).toBe(200);
  expect((await page.request.post("/api/v1/ai/limits", { headers: origin, data: { scope: "organization", period: "daily" } })).status()).toBe(422);
  expect((await page.request.post("/api/v1/ai/limits", { data: { scope: "organization", period: "monthly", maxCalls: 5 } })).status()).toBe(403);
  const ov = await (await page.request.get("/api/v1/ai")).json();
  expect(ov.data.policy.paidMonthlyBudgetUsd).toBe(0);
  expect(ov.data.limits).toHaveLength(1);
  expect(ov.data.catalog[0]).toMatchObject({ modelName: "local-e2e-model", enabled: false, pricing: null });
  expect(ov.data.discoveryJobs.find((j: { key: string }) => j.key === "scan_web").runnable).toBe(false);
  expect(JSON.stringify(ov)).not.toMatch(/api[_-]?key/i);
  const preview = await (await page.request.get("/api/v1/ai/routing?task=synthesis")).json();
  expect(preview.data.candidates).toEqual([]);
  expect((await (await page.request.get("/api/v1/ai/invocations")).json()).data).toEqual([]);

  // Queue a mission with model reasoning (no worker runs here).
  await page.goto("/opportunities/new");
  await page.fill("input[name=title]", "AI routed receipts");
  await page.fill("input[name=summary]", "Bookkeepers chase receipts.");
  await Promise.all([page.waitForURL(/\/opportunities\/[0-9a-f-]{36}$/), page.click("button:has-text('Save opportunity')")]);
  const opportunityId = new URL(page.url()).pathname.split("/")[2];
  await page.goto("/agents/missions");
  await page.selectOption("#ms-agent", "market_research");
  await page.selectOption("#ms-subject", `opportunity:${opportunityId}`);
  await page.fill("#ms-objective", "Audit the receipt evidence with model reasoning");
  await page.selectOption("#ms-reasoning", "model");
  await Promise.all([page.waitForURL(/\/agents\/missions\/[0-9a-f-]{36}$/), page.click("button:has-text('Queue mission')")]);
  await expect(page.getByText("model reasoning").first()).toBeVisible();
  await expect(page.getByTestId("execution-label")).toContainText("Deterministic");
  await expect(page.getByTestId("contract-market_research")).toHaveCount(0); // contracts live on the missions list page

  await page.goto("/ai/invocations");
  await expect(page.getByText("No AI call recorded")).toBeVisible();

  expect(errors).toEqual([]);
});
