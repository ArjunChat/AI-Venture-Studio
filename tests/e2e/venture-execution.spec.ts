import { expect, test } from "@playwright/test";

/**
 * Phase 3: approved opportunity → venture → blueprint → product deliverables →
 * implementation package (artifacts, static checks, tasks) → operations →
 * launch readiness → agent pipeline → portfolio execution dashboard, plus the
 * phone layout. Everything is rule-based: no model calls, no deployment.
 */
const stamp = Date.now();

test("venture creation and execution lifecycle", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Exec Owner");
  await page.fill("input[name=email]", `e2e-exec-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Exec ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  // Approved opportunity.
  await page.goto("/opportunities/new");
  await page.fill("input[name=title]", "Receipt chasing for bookkeepers");
  await page.fill("input[name=summary]", "Bookkeepers spend hours chasing client receipts.");
  await Promise.all([page.waitForURL(/\/opportunities\/[0-9a-f-]{36}$/), page.click("button:has-text('Save opportunity')")]);
  const oppUrl = new URL(page.url()).pathname;
  await page.goto(`${oppUrl}/score`);
  const selects = page.locator("select[name^=score_]");
  await selects.nth(0).selectOption("7");
  await Promise.all([page.waitForURL(/tab=scoring/), page.locator("button:has-text('Save scores')").first().click()]);
  await page.goto(oppUrl);
  await page.selectOption("select[name=stage]", "opportunity_scored");
  await page.click("button:has-text('Move')");
  await page.click("a:has-text('Request approval')");
  await page.waitForURL(/approvals\/new/);
  await Promise.all([page.waitForURL(/\/approvals\/[0-9a-f-]{36}$/), page.click("button:has-text('Submit for approval')")]);
  await page.click("label:has-text('Approve')");
  await page.click("button:has-text('Record decision')");
  await expect(page.getByText("Outcome")).toBeVisible();

  // Venture from the approved opportunity.
  await page.goto(oppUrl);
  await page.click("a:has-text('Create venture')");
  await page.waitForURL(/ventures\/new/);
  await page.fill("input[name=name]", "Receipt Relay");
  await Promise.all([page.waitForURL(/\/ventures\/[0-9a-f-]{36}$/), page.click("button:has-text('Save venture')")]);
  const ventureUrl = new URL(page.url()).pathname;
  const ventureId = ventureUrl.split("/")[2];

  // Build & launch tab: rule-based notice, unlocked by the approval.
  await page.getByRole("link", { name: "Build & launch" }).click();
  await expect(page.getByText("Rule-based execution — nothing is deployed, published or sent")).toBeVisible();
  await expect(page.getByText("Execution is locked for this venture")).toHaveCount(0);

  // Blueprint: inputs → generate; missing sections stay missing.
  await page.goto(`${ventureUrl}?tab=build&section=blueprint`);
  await page.fill("#bp-capabilities", "Request receipts from clients\nMatch receipts to transactions");
  await page.fill("#bp-entities", "Client\nReceipt");
  await page.fill("#bp-platforms", "Web");
  await page.fill("#bp-launchMilestones", "Private beta | 2027-03-01");
  await page.click("button:has-text('Save inputs and generate blueprint')");
  await expect(page.getByText(/Blueprint generated/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Venture blueprint v1/)).toBeVisible();
  await expect(page.getByTestId("bp-section-product_requirements")).toContainText("Request receipts from clients");
  await expect(page.getByTestId("bp-section-pricing_hypotheses")).toContainText("missing");

  // Product deliverables.
  await page.goto(`${ventureUrl}?tab=build&section=product`);
  await page.getByRole("button", { name: "Generate deliverables" }).click();
  await expect(page.getByText(/Product deliverables generated/)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("deliverable-prd")).toBeVisible();
  await page.getByTestId("deliverable-prd").getByRole("link").click();
  await expect(page.getByTestId("deliverable-body")).toContainText("FR-1");
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page.getByText(/Accepted by E2E Exec Owner/)).toBeVisible();

  // Implementation package: artifacts, static checks, tasks, no deployment.
  await page.goto(`${ventureUrl}?tab=build&section=mvp`);
  await expect(page.getByText("No code-generation environment")).toBeVisible();
  await page.getByRole("button", { name: "Generate implementation package" }).click();
  await expect(page.getByText(/Build 1 generated: static checks/)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("check-secrets_scan")).toContainText("pass");
  await expect(page.getByText("db/migrations/001_init.sql")).toBeVisible();
  await expect(page.getByTestId("task-T-setup")).toBeVisible();

  // A task cannot be done before its dependencies.
  await page.getByTestId("task-T-db").locator("select[name=status]").selectOption("done");
  await page.getByTestId("task-T-db").getByRole("button", { name: "Update" }).click();
  await expect(page.getByTestId("task-T-db").getByText(/Finish .* first/)).toBeVisible();

  // Artifact download is plain text with nosniff.
  const artifactHref = await page.getByRole("link", { name: /Download README\.md/ }).getAttribute("href");
  const dl = await page.request.get(artifactHref!);
  expect(dl.ok()).toBe(true);
  expect(dl.headers()["content-type"]).toContain("text/plain");
  expect(dl.headers()["x-content-type-options"]).toBe("nosniff");

  // Operations documents.
  await page.goto(`${ventureUrl}?tab=build&section=operations`);
  await page.getByRole("button", { name: "Draft operating documents" }).click();
  await expect(page.getByText("Operating documents drafted.")).toBeVisible();

  // Launch readiness: documentation alone does not make it launch-ready.
  await page.goto(`${ventureUrl}?tab=build&section=launch`);
  await page.getByRole("button", { name: "Save assessment" }).click();
  await expect(page.getByText("Launch readiness assessed and saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Launch-ready", { exact: true }).locator("..")).toContainText("No");

  // Agent pipeline: a live-model pipeline is refused under the $0 limit.
  await page.goto(`${ventureUrl}?tab=build&section=jobs`);
  await page.selectOption("#pl-executor", "live_model");
  await page.click("button:has-text('Queue and run pipeline')");
  await expect(page.getByText(/Pipeline ran: 0\/6 succeeded/)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("job-blueprint")).toContainText("failed");
  await expect(page.getByTestId("job-blueprint")).toContainText(/not available|spending limit/i);

  // API: execution workspace and the portfolio dashboard.
  const ex = await page.request.get(`/api/v1/ventures/${ventureId}/execution`);
  expect(ex.ok()).toBe(true);
  const exData = (await ex.json()).data;
  expect(exData.blueprint.version).toBe(1);
  expect(exData.launch.launchReady).toBe(false);

  await page.goto("/ventures/execution");
  await expect(page.getByText("No capital is allocated here")).toBeVisible();
  await expect(page.getByRole("link", { name: "Receipt Relay" })).toBeVisible();
  const pf = await page.request.get("/api/v1/portfolio/execution");
  expect((await pf.json()).data.caveat).toMatch(/does not allocate capital/);

  // Phone layout: the build overview fits without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${ventureUrl}?tab=build`);
  await expect(page.getByText("Execution progress")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  expect(errors).toEqual([]);
});
