import { expect, test } from "@playwright/test";

test("Phase 1 mobile E2E: signup -> onboarding -> generate ideas -> view idea details", async ({
  page,
}) => {
  const uniqueEmail = `creator-${Date.now()}@test.local`;

  await page.goto("/signup");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

  await page.fill("#signup-name", "مصطفى تيست");
  await page.fill("#signup-email", uniqueEmail);
  await page.fill("#signup-password", "StrongPass123!");
  await page.click('button[type="submit"]');

  await page.waitForURL("**/onboarding");

  // Step 1
  await page.fill("#ob-niche", "مراجعات موبايلات واقتصاد");
  await page.fill("#ob-audience", "شباب الجامعات في مصر");
  await page.click('button:has-text("التالي")');

  // Step 2
  await page.click('button:has-text("التالي")');

  // Step 3
  await page.click('button:has-text("التالي")');

  // Step 4 -> Finish
  await page.click('button:has-text("احفظ وروح لأفكار اليوم")');
  await page.waitForURL("**/");

  // Generate ideas
  await expect(page.locator("text=أفكار النهارده الجاهزة للتصوير")).toBeVisible();
  await page.click('button:has-text("هات ٣ أفكار جديدة")');

  // Should show Mock AI banner and generated idea cards
  await expect(page.locator("text=توليد محاكاة (Mock AI)").first()).toBeVisible({
    timeout: 15_000,
  });

  // Open first idea detail page
  await page.click('a:has-text("افتح خطة التصوير")');
  await page.waitForURL("**/ideas/**");

  await expect(page.locator("text=٣ خطافات بديلة لأول ثانيتين")).toBeVisible();
  await expect(page.locator("text=خطة التصوير ثانية بثانية")).toBeVisible();
  await expect(page.locator("text=تكييف النشر لكل منصة")).toBeVisible();

  // Check mobile layout has no horizontal overflow
  const hasHorizontalOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;
  });
  expect(hasHorizontalOverflow).toBe(false);
});
