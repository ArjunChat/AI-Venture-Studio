import { expect, test } from "@playwright/test";

test("pages send a Content-Security-Policy and the auth callback is safe in local mode", async ({ page, request }) => {
  const res = await request.get("/login");
  const csp = res.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(res.headers()["x-frame-options"]).toBe("DENY");

  // Local-auth mode: the email-link callback never signs anyone in, and never redirects off-site.
  const cb = await request.get("/auth/callback?next=//evil.example&code=fake", { maxRedirects: 0 });
  expect(cb.status()).toBeGreaterThanOrEqual(300);
  expect(cb.status()).toBeLessThan(400);
  expect(new URL(cb.headers()["location"]!, "http://x").pathname).toBe("/login");

  // The page still renders and hydrates under the policy (no CSP violations block it).
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
  });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(violations).toEqual([]);
});
