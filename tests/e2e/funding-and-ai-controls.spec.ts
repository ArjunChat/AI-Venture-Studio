import { expect, test } from "@playwright/test";

/**
 * Phase 1.5: AI execution controls default to a $0 paid budget, the emergency
 * stop works, and the Funding Intelligence flow refuses unverified claims.
 */
const stamp = Date.now();

test("AI controls and funding intelligence", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Funding Owner");
  await page.fill("input[name=email]", `e2e-funding-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Funding ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  // AI execution controls: $0 paid budget by default; engage and release the stop.
  await page.goto("/finance");
  await expect(page.getByText("Paid AI spending is not authorized ($0 budget).")).toBeVisible();
  await page.fill("input[name=reason]", "E2E drill");
  await page.click("button:has-text('Engage emergency stop')");
  await expect(page.getByText(/Emergency stop engaged/)).toBeVisible();
  await page.goto("/agents");
  await expect(page.getByText(/AI emergency stop is engaged/)).toBeVisible();
  await page.goto("/finance");
  await page.click("button:has-text('Release emergency stop')");
  await expect(page.getByText(/Emergency stop engaged/)).toHaveCount(0);

  // Applicant entity (unincorporated founder) — facts only.
  await page.goto("/funding?tab=entities");
  await page.fill("input[name=name]", "Founder (unincorporated)");
  await page.click("button:has-text('Record entity')");
  await expect(page.getByText("Details unverified")).toBeVisible();

  // Program from its official source (unverified at first).
  await page.goto("/funding?tab=programs");
  await page.fill("input[name=name]", "Example Innovation Grant");
  await page.fill("input[name=officialUrl]", "https://example.gov/grant");
  await Promise.all([page.waitForURL(/\/funding\/programs\/[0-9a-f-]{36}$/), page.click("button:has-text('Add program')")]);
  await expect(page.getByText("Not verified against the official source")).toBeVisible();

  // Verified eligibility is refused while the source is unverified.
  const form = page.locator("form").filter({ has: page.locator("button:has-text('Add assessment')") });
  await form.locator("select[name=legalEntityId]").selectOption({ label: "Founder (unincorporated) (unverified)" });
  await form.locator("select[name=eligibilityStatus]").selectOption("verified_eligible");
  await form.locator("input[name=eligibilityBasis]").fill("Read the page");
  await form.locator("button:has-text('Add assessment')").click();
  await expect(page.getByText(/Verify the program's official source/)).toBeVisible();

  // An honest "potentially eligible" assessment is fine.
  await page.waitForLoadState("networkidle");
  await expect(async () => {
    await form.locator("select[name=legalEntityId]").selectOption({ label: "Founder (unincorporated) (unverified)" });
    await form.locator("select[name=eligibilityStatus]").selectOption("potentially_eligible");
    await expect(form.locator("select[name=legalEntityId]")).not.toHaveValue("", { timeout: 500 });
    await expect(form.locator("select[name=eligibilityStatus]")).toHaveValue("potentially_eligible", { timeout: 500 });
  }).toPass();
  await form.locator("button:has-text('Add assessment')").click();
  await expect(page.getByText("Assessment added.")).toBeVisible();
  await page.goto("/funding");
  await expect(page.locator("main")).toContainText("Potentially eligible");

  expect(errors).toEqual([]);
});
