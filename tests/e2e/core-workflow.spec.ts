import { expect, test, type Page } from "@playwright/test";

/**
 * Golden path: sign up → capture an opportunity → add evidence → score it →
 * request and record a human approval → create a venture → dry-run an agent.
 */
const stamp = Date.now();
const email = `e2e-${stamp}@example.test`;
const password = "e2e-password-long-enough";

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test("core venture workflow", async ({ page }) => {
  const errors = collectErrors(page);

  // Sign up (creates the organization; user becomes owner).
  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Owner");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", password);
  await page.fill("input[name=organizationName]", `E2E Studio ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);
  await expect(page.locator("main")).toContainText(/Overview|Command/i);

  // Opportunity.
  await page.goto("/opportunities/new");
  await page.fill("input[name=title]", "E2E reconciliation for dental clinics");
  await page.fill("input[name=summary]", "Manual insurance reconciliation is slow.");
  await Promise.all([page.waitForURL(/\/opportunities\/[0-9a-f-]{36}$/), page.click("button:has-text('Save opportunity')")]);
  const oppUrl = new URL(page.url()).pathname;
  const oppId = oppUrl.split("/")[2];

  // Evidence: a verified fact must cite a source URL.
  await page.goto(`/evidence/new?opportunityId=${oppId}`);
  await page.click("text=Verified fact");
  await page.fill("input[name=title]", "Forum thread describing reconciliation pain");
  await page.click("button:has-text('Save evidence')");
  // The validation error (role=alert), not the explanatory callout that shares its wording.
  await expect(page.getByRole("alert").filter({ hasText: "A verified fact must cite a source URL" })).toBeVisible();
  // The form re-renders once the failed action settles; fill after that.
  await page.waitForLoadState("networkidle");
  const url = page.locator("input[name=sourceUrl]");
  await expect(async () => {
    await url.fill("https://example.com/thread");
    await expect(url).toHaveValue("https://example.com/thread", { timeout: 500 });
  }).toPass();
  await Promise.all([page.waitForURL(/tab=evidence/), page.click("button:has-text('Save evidence')")]);
  await expect(page.locator("main")).toContainText("Verified by");

  // Scoring.
  await page.goto(`${oppUrl}/score`);
  const selects = page.locator("select[name^=score_]");
  await selects.nth(0).selectOption("8");
  await selects.nth(1).selectOption("6");
  await Promise.all([page.waitForURL(/tab=scoring/), page.locator("button:has-text('Save scores')").first().click()]);
  await expect(page.locator("main")).toContainText(/not proof of validation/i);

  // Approval: move to scored, request, approve.
  await page.goto(oppUrl);
  await page.selectOption("select[name=stage]", "opportunity_scored");
  await page.click("button:has-text('Move')");
  await page.click("a:has-text('Request approval')");
  await page.waitForURL(/approvals\/new/);
  await Promise.all([page.waitForURL(/\/approvals\/[0-9a-f-]{36}$/), page.click("button:has-text('Submit for approval')")]);
  await page.click("label:has-text('Approve')");
  await page.click("button:has-text('Record decision')");
  await expect(page.getByText("Outcome")).toBeVisible();

  // Venture creation is only offered once approved.
  await page.goto(oppUrl);
  await page.click("a:has-text('Create venture')");
  await page.waitForURL(/ventures\/new/);
  await page.fill("input[name=name]", `E2E Venture ${stamp}`);
  await Promise.all([page.waitForURL(/\/ventures\/[0-9a-f-]{36}$/), page.click("button:has-text('Save venture')")]);
  await expect(page.locator("main")).toContainText("Not reported");

  // Audit log records the workflow.
  await page.goto("/audit");
  await expect(page.locator("main")).toContainText(/approval/i);

  expect(errors).toEqual([]);
});

test("unauthenticated users are redirected to login", async ({ page }) => {
  await page.goto("/opportunities");
  await expect(page).toHaveURL(/\/login/);
});
