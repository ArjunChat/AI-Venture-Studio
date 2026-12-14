import { expect, test } from "@playwright/test";

/**
 * Phase 2: problem discovery from human observations, the rule-based Market
 * Research Agent (clearly labelled, $0), venture evaluation and validation
 * experiments, pipeline signals, and the mobile layout of the new screens.
 */
const stamp = Date.now();

test("venture intelligence workflow", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Intel Owner");
  await page.fill("input[name=email]", `e2e-intel-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Intel ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  // Agent Command Center: honest capability labels, then problem discovery.
  await page.goto("/agents");
  await expect(page.getByText("Rule-based mode").first()).toBeVisible();
  await page.getByRole("link", { name: /Market Research Agent/ }).first().click();
  await expect(page.getByText("Runs now (rule-based, $0)").first()).toBeVisible();
  await expect(page.getByText("Needs a model (blocked: $0 budget)").first()).toBeVisible();
  await page.fill("input[name=segment]", "Independent veterinary clinics");
  await page.fill("textarea[name=observations]", "Reception staff re-type lab results into the practice system by hand.");
  await page.click("button:has-text('Add to Inbox')");
  await expect(page.getByText(/Added 1 opportunity to the Inbox as unvalidated hypotheses/)).toBeVisible();

  // The new opportunity: Intelligence tab, rule-based run.
  await page.goto("/opportunities?view=table");
  await expect(page.getByRole("columnheader", { name: "Next action" })).toBeVisible();
  await page.getByRole("link", { name: /Reception staff re-type lab results/ }).click();
  await page.getByRole("link", { name: "Intelligence", exact: true }).click();
  await expect(page.getByText("Not an AI research run")).toBeVisible();
  await expect(page.getByText("A score is not proof of viability")).toBeVisible();
  await page.click("button:has-text('Run rule-based analysis')");
  await expect(page.getByText(/Rule-based analysis complete \(no AI model, no web research, \$0\)/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("Proposed by rule-based agent").first()).toBeVisible();
  await expect(page.getByText("Planned").first()).toBeVisible();

  // Evaluation: three criteria give a total, saved as version 1.
  await page.click("summary:has-text('Evaluate')");
  await page.selectOption("select[name=businessModel]", "vertical_software");
  for (const k of ["problem_severity", "willingness_to_pay", "technical_feasibility"]) await page.selectOption(`select[name=score_${k}]`, "7");
  await page.click("button:has-text('Save new version')");
  await expect(page.getByText("Evaluation saved as a new version.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Version 1 · Vertical/)).toBeVisible();

  // Mobile: the intelligence tab fits a phone screen without sideways scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText("Venture workflow")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  expect(errors).toEqual([]);
});
