import { test, expect } from "@playwright/test";

test("Phase 5 mobile walkthrough (390x844): all screens, zero overflow, PWA assets", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Verify PWA assets & security headers
  const manifestRes = await request.get("/manifest.webmanifest");
  expect(manifestRes.status()).toBe(200);
  expect(manifestRes.headers()["x-content-type-options"]).toBe("nosniff");
  expect(manifestRes.headers()["x-frame-options"]).toBe("DENY");

  const swRes = await request.get("/sw.js");
  expect(swRes.status()).toBe(200);

  const offlineRes = await request.get("/offline.html");
  expect(offlineRes.status()).toBe(200);

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // Login as admin to walk through both creator & admin screens
  await page.goto("/login");
  await page.getByLabel(/البريد الإلكتروني/i).fill("admin@trendshot.local");
  await page.getByLabel(/كلمة المرور/i).fill("AdminPass123!");
  await page.getByRole("button", { name: /دخول|تسجيل الدخول/i }).click();
  await page.waitForURL((url) => url.pathname === "/" || url.pathname === "/onboarding", {
    timeout: 15000,
  });

  const routes = ["/", "/trends", "/studio", "/calendar", "/saved", "/results", "/settings", "/admin"];
  for (const route of routes) {
    await page.goto(route, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow, `Horizontal overflow on ${route}`).toBeLessThanOrEqual(2);
  }

  expect(pageErrors, `Page errors: ${pageErrors.join("; ")}`).toHaveLength(0);
  expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toHaveLength(0);
});
