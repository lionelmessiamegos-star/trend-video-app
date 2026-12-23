import { expect, test } from "@playwright/test";

test("Phase 2 mobile E2E: trends explorer filters, source attribution, and ride trend", async ({
  page,
}) => {
  await page.goto("/login");
  await page.fill("#login-email", "demo@trendshot.local");
  await page.fill("#login-password", "DemoPass123!");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/");

  await page.goto("/trends");
  await expect(page.locator("text=مستكشف التريندات والإشارات")).toBeVisible();

  // Manual curated trend should be visible with source and date
  await expect(page.locator("text=فورمات: المتوقع vs الواقع").first()).toBeVisible();
  await expect(page.locator("text=تحرير يدوي").first()).toBeVisible();

  // Unverified meme must be visibly labelled and disabled from riding
  await expect(page.locator("text=ميم غير مؤكد (محجوب عن الأفكار)")).toBeVisible();

  // Ride a verified trend
  const rideBtn = page.locator('button:has-text("اركب التريند لتخصصك")').first();
  await expect(rideBtn).toBeEnabled();
  await rideBtn.click();
  await page.waitForURL("**/ideas/**", { timeout: 15_000 });
  await expect(page.locator("text=١. حقائق مرصودة (بيانات المصدر)")).toBeVisible();
});
