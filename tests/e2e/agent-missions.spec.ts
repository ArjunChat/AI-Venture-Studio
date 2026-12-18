import { expect, test } from "@playwright/test";

/**
 * Agent operating system: queue a mission from the UI, see its contract terms,
 * cancel it; the API refuses external tools and exposes the registry. No
 * worker runs during E2E (the worker path is covered by integration tests).
 */
const stamp = Date.now();
// A separate client network for the sign-up limiter (5 per client per hour).
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.41" } });

test("agent missions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Agent Owner");
  await page.fill("input[name=email]", `e2e-agents-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Agents ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  await page.goto("/opportunities/new");
  await page.fill("input[name=title]", "Bookkeeper receipt chasing");
  await page.fill("input[name=summary]", "Bookkeepers spend hours chasing client receipts.");
  await Promise.all([page.waitForURL(/\/opportunities\/[0-9a-f-]{36}$/), page.click("button:has-text('Save opportunity')")]);
  const opportunityId = new URL(page.url()).pathname.split("/")[2];

  await page.goto("/agents");
  await page.getByRole("link", { name: "Agent missions" }).click();
  await expect(page.getByRole("heading", { name: "Agent missions" })).toBeVisible();
  await expect(page.getByText("Rule-based runtime · $0 AI cost")).toBeVisible();

  // Queue a coordinator mission from the form.
  await page.selectOption("#ms-agent", "opportunity_validation");
  await page.selectOption("#ms-subject", `opportunity:${opportunityId}`);
  await page.fill("#ms-objective", "Assess whether receipt chasing is worth building");
  await Promise.all([page.waitForURL(/\/agents\/missions\/[0-9a-f-]{36}$/), page.click("button:has-text('Queue mission')")]);
  const missionId = new URL(page.url()).pathname.split("/")[3];
  await expect(page.getByText("Waiting for a background worker")).toBeVisible();
  await expect(page.getByText("decision.recommend").first()).toBeVisible();
  await expect(page.getByText("$0 (no model call)")).toBeVisible();

  // API: external tools are never granted; the registry is visible.
  const origin = { origin: new URL(page.url()).origin };
  const bad = await page.request.post("/api/v1/agent-missions", { headers: origin, data: { agentKey: "market_research", objective: "Email the customers for me", subject: `opportunity:${opportunityId}`, tools: ["email.send"] } });
  expect(bad.status()).toBe(422);
  expect((await page.request.post("/api/v1/agent-missions", { data: { agentKey: "market_research", objective: "Cross-site attempt", subject: `opportunity:${opportunityId}` } })).status()).toBe(403);
  const os = await (await page.request.get("/api/v1/agent-os")).json();
  expect(os.data.contract).toHaveLength(13);
  expect(os.data.aiCostUsd).toBe(0);
  const detail = await (await page.request.get(`/api/v1/agent-missions/${missionId}`)).json();
  expect(detail.data.mission.status).toBe("queued");
  expect(detail.data.jobs[0].stepKey).toBe("agent_mission");

  // Cancel from the UI.
  // (The button and its message unmount once the page refreshes with the new state.)
  await page.click("button:has-text('Cancel mission')");
  await expect(page.getByRole("button", { name: "Cancel mission" })).toHaveCount(0);
  // The button relabels to "Cancelling…" while pending: wait for the action to land before reloading.
  await expect(page.getByRole("button", { name: /Cancel(ling)?/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("cancelled").first()).toBeVisible();
  expect((await (await page.request.get(`/api/v1/agent-missions/${missionId}`)).json()).data.mission.status).toBe("cancelled");

  expect(errors).toEqual([]);
});
