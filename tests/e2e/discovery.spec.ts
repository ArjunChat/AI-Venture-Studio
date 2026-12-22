import { expect, test } from "@playwright/test";

/**
 * Discovery command center: the page states honestly that nothing is
 * monitored (no worker runs during E2E), an admin enables public-source
 * retrieval and adds a source, a cycle is queued and cancelled, and the API
 * refuses blocked connectors and cross-site requests. Nothing is fetched:
 * cycles only run in the background worker, which E2E does not start.
 */
const stamp = Date.now();
test.use({ extraHTTPHeaders: { "x-forwarded-for": "198.51.100.57" } });

test("discovery command center", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/signup");
  await page.fill("input[name=fullName]", "E2E Discovery Owner");
  await page.fill("input[name=email]", `e2e-discovery-${stamp}@example.test`);
  await page.fill("input[name=password]", "e2e-password-long-enough");
  await page.fill("input[name=organizationName]", `E2E Discovery ${stamp}`);
  await Promise.all([page.waitForURL((u) => u.pathname === "/"), page.click("button[type=submit]")]);

  await page.getByRole("link", { name: "Discovery Command Center" }).click();
  await expect(page.getByRole("heading", { name: "Discovery Command Center" })).toBeVisible();
  await expect(page.getByTestId("discovery-state")).toContainText("Web retrieval is off");
  await expect(page.getByTestId("discovery-connectors")).toContainText("Reddit");
  await expect(page.getByTestId("discovery-connectors")).toContainText("blocked");

  await page.click("button:has-text('Enable public-source retrieval')");
  await expect(page.getByTestId("discovery-state")).toContainText("No enabled source");

  await page.selectOption("#ds-connector", "hacker_news");
  await page.fill("#ds-label", "Invoice reconciliation pain");
  await page.fill("#ds-terms", "invoice reconciliation");
  await page.click("button:has-text('Add source')");
  await expect(page.getByTestId("discovery-sources")).toContainText("Invoice reconciliation pain");
  // With a source but no worker, the page says plainly that nothing is monitored.
  await expect(page.getByTestId("discovery-state")).toContainText("NOT being monitored");

  await page.getByTestId("discovery-sources").getByRole("button", { name: "Queue cycle now" }).click();
  await expect(page.getByTestId("discovery-cycles")).toContainText("manual");
  await expect(page.getByTestId("discovery-cycles")).toContainText("queued");
  await page.getByTestId("discovery-cycles").getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("discovery-cycles")).toContainText("cancelled");

  // Ranked portfolio and learning sections render, empty and honest.
  await expect(page.getByTestId("discovery-portfolio")).toContainText("No open candidates yet");
  await expect(page.getByTestId("discovery-learning")).toContainText("0 outcome(s) recorded");

  // API checks.
  const origin = { origin: new URL(page.url()).origin };
  const overview = await (await page.request.get("/api/v1/discovery/overview")).json();
  expect(overview.data.state).toBe("worker_stopped");
  expect(overview.data.worker.active).toBe(0);
  expect(overview.data.cycles[0].status).toBe("cancelled");
  expect(JSON.stringify(overview)).not.toMatch(/api[_-]?key/i);
  const blocked = await page.request.post("/api/v1/discovery/sources", { headers: origin, data: { connectorId: "reddit", label: "Reddit", terms: ["x y z"] } });
  expect(blocked.status()).toBe(422);
  const cross = await page.request.post("/api/v1/discovery/sources", { data: { connectorId: "hacker_news", label: "Cross site", terms: ["x y z"] } });
  expect(cross.status()).toBe(403);
  const list = await (await page.request.get("/api/v1/discovery/candidates")).json();
  expect(list.data).toEqual([]);
  const pf = await (await page.request.get("/api/v1/discovery/portfolio")).json();
  expect(pf.data.entries).toEqual([]);
  const learning = await (await page.request.get("/api/v1/discovery/learning")).json();
  expect(learning.data.stats.total).toBe(0);
  const calib = await page.request.post("/api/v1/discovery/calibrations", { headers: origin, data: {} });
  expect(calib.status()).toBe(200);
  expect((await calib.json()).data.sufficient).toBe(false);
  expect((await (await page.request.get("/api/v1/discovery/learning")).json()).data.calibrations).toEqual([]);

  expect(errors).toEqual([]);
});
