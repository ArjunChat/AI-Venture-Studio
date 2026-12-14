import { expect, test } from "@playwright/test";

/**
 * Phase 2.1: the venture GTM & Revenue workspace — business model, rule-based
 * GTM agents ($0, clearly labelled), revenue model with missing inputs and
 * projections, growth experiment approval gating, the portfolio growth view
 * and the phone layout.
 */
const stamp = Date.now();

test("GTM and revenue workspace", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E GTM Owner");
  await page.fill("input[name=email]", `e2e-gtm-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E GTM ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  // A venture without an opportunity link (allowed for admins/owners).
  await page.goto("/ventures/new");
  await page.fill("input[name=name]", "Ledger Nudge");
  await page.fill("textarea[name=targetCustomer]", "Independent bookkeepers");
  await Promise.all([page.waitForURL(/\/ventures\/[0-9a-f-]{36}$/), page.click("button[type=submit]")]);

  // GTM tab: planning-only notice and business model.
  await page.getByRole("link", { name: "GTM & revenue" }).click();
  await expect(page.getByText("Planning workspace — nothing here is executed")).toBeVisible();
  await page.selectOption("select[name=businessModel]", "micro_saas");
  await page.click("form:has(select[name=businessModel]) button[type=submit]");
  await expect(page.getByText("Business model saved.")).toBeVisible();

  // Rule-based Customer Intelligence agent.
  await page.reload();
  const card = page.locator("div.space-y-1\\.5", { hasText: "Customer Intelligence Agent" }).first();
  await card.getByRole("button", { name: "Run rule-based draft" }).click();
  await expect(page.getByText(/Rule-based: no AI model, no web research, \$0/).first()).toBeVisible();
  await page.getByRole("link", { name: "Customers", exact: true }).click();
  await expect(page.getByText("Independent bookkeepers").first()).toBeVisible();

  // Revenue model: missing inputs are listed, never guessed.
  await page.getByRole("link", { name: "Revenue model", exact: true }).click();
  await expect(page.getByText("These are not actual results.").first()).toBeVisible();
  await page.fill("#rm-name", "Base subscription");
  await page.getByLabel("Price per customer per month — Base").fill("49");
  await page.click("button:has-text('Create model')");
  await expect(page.getByText(/Revenue model saved/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Missing inputs \(6\)/)).toBeVisible();

  // Growth experiment with spending: needs approval before it can start.
  await page.getByRole("link", { name: "Growth experiments", exact: true }).click();
  await page.fill("#gx-title", "Bookkeeper community post");
  await page.fill("#gx-hyp", "Bookkeepers in online communities will join a waitlist for receipt chasing.");
  await page.fill("#gx-seg", "Independent bookkeepers");
  await page.fill("#gx-design", "One helpful post in two communities with a waitlist link.");
  await page.fill("#gx-exp", "At least 20 waitlist sign-ups");
  await page.fill("#gx-sm", "20 waitlist sign-ups in 14 days");
  await page.fill("#gx-fail", "Fewer than 5 sign-ups");
  await page.fill("#gx-next", "Interview the sign-ups");
  await page.click("button:has-text('Plan experiment')");
  await expect(page.getByText(/Growth experiment planned/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("needs approval").first()).toBeVisible();
  await page.getByRole("button", { name: "Request approval" }).click();
  await expect(page.getByText("approval pending").first()).toBeVisible();

  // Portfolio growth view: transparent, allocates nothing.
  await page.goto("/ventures/growth");
  await expect(page.getByText("No capital is allocated here")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ledger Nudge" })).toBeVisible();

  // API: same data, projection labelled.
  const api = await page.request.get("/api/v1/portfolio/growth");
  expect(api.ok()).toBe(true);
  expect((await api.json()).data.caveat).toMatch(/nothing here allocates capital/);

  // Phone layout: the GTM overview fits without sideways scrolling.
  await page.goto("/ventures");
  await page.getByRole("link", { name: /Ledger Nudge/ }).first().click();
  await Promise.all([page.waitForURL(/tab=gtm/), page.getByRole("link", { name: "GTM & revenue" }).click()]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByText("Commercial readiness")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);

  expect(errors).toEqual([]);
});
