import { expect, test } from "@playwright/test";

/**
 * Validation Workspace (Stage E): the dashboard is honest when nothing is in
 * validation, a comparison with no candidates recommends no pilot ("none
 * ready") and is stored as a proposal, the pilot page says so, the history
 * lists the run, and the API refuses cross-site writes, unknown candidates
 * and accepting a run that recommends nothing. No worker runs during E2E, so
 * no discovery candidate exists here; the full workflow (interviews,
 * commitments, experiments, approvals, a recommended pilot) is covered by
 * tests/integration/validation.test.ts.
 */
const stamp = Date.now();
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.58" } });

test("validation workspace", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Validation Owner");
  await page.fill("input[name=email]", `e2e-validation-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Validation ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  await page.getByRole("link", { name: "Validation Workspace" }).click();
  await expect(page.getByRole("heading", { name: "Validation Workspace" })).toBeVisible();
  await expect(page.getByTestId("validation-counts")).toContainText("Under validation");
  await expect(page.getByTestId("validation-counts")).toContainText("Ready for selection");
  await expect(page.getByText("Nothing in validation yet")).toBeVisible();
  await expect(page.getByText("No open discovery candidate is waiting")).toBeVisible();

  await page.getByRole("link", { name: "Comparison" }).click();
  await expect(page.getByRole("heading", { name: "Portfolio comparison" })).toBeVisible();
  await page.click("button:has-text('Run comparison')");
  await expect(page.getByText("No candidate is ready for a pilot")).toBeVisible();
  await expect(page.getByText("No candidates are under validation.")).toBeVisible();

  await page.getByRole("link", { name: "Pilot recommendation" }).click();
  await expect(page.getByTestId("none-ready")).toContainText("No candidates are under validation");

  await page.getByRole("link", { name: "Decision history" }).click();
  await expect(page.getByRole("heading", { name: "Decision history" })).toBeVisible();
  await expect(page.getByText("None ready").first()).toBeVisible();
  await expect(page.getByText("Default weights in use for every profile.")).toBeVisible();

  // API checks.
  const origin = { origin: new URL(page.url()).origin };
  const ws = await (await page.request.get("/api/v1/validation")).json();
  expect(ws.data.counts.underValidation).toBe(0);
  expect(ws.data.rows).toEqual([]);
  const run = await (await page.request.get("/api/v1/validation/selection")).json();
  expect(run.data.outcome).toBe("none_ready");
  expect(run.data.result.recommendation).toBeNull();
  // A run that recommends nothing cannot be accepted.
  const accept = await page.request.post(`/api/v1/validation/selection/${run.data.id}/decision`, { headers: origin, data: { decision: "accept", comment: "Trying to force a winner" } });
  expect(accept.status()).toBe(422);
  const cross = await page.request.post("/api/v1/validation/selection", { data: {} });
  expect(cross.status()).toBe(403);
  const missing = await page.request.post("/api/v1/validation", { headers: origin, data: { candidateId: "00000000-0000-4000-8000-000000000000", reason: "Validate a candidate that is not there" } });
  expect(missing.status()).toBe(404);
  const notJson = await page.request.post("/api/v1/validation", { headers: { ...origin, "content-type": "text/plain" }, data: "x" });
  expect(notJson.status()).toBe(415);
  const weights = await page.request.post("/api/v1/validation/weights", { headers: origin, data: { profile: "b2b_saas" } });
  expect(weights.status()).toBe(201);
  expect((await weights.json()).data.stored).toBe(false);
  const hist = await (await page.request.get("/api/v1/validation/history")).json();
  expect(hist.data.runs.length).toBe(1);
  expect(hist.data.weights).toEqual([]);

  expect(errors).toEqual([]);
});
