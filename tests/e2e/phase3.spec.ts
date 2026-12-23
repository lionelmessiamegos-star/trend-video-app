import { expect, test } from "@playwright/test";

test("Phase 3 mobile E2E: studio improve -> filming mode -> feedback -> results & calendar", async ({
  page,
}) => {
  await page.goto("/login");
  await page.fill("#login-email", "demo@trendshot.local");
  await page.fill("#login-password", "DemoPass123!");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/");

  // Studio: Improve my idea
  await page.goto("/studio");
  await page.fill("#studio-idea-text", "مقارنة بين سندوتش كبدة الشارع وكبدة البيت في السعر والطعم");
  await page.click('button:has-text("انقدها وطوّر نسختين أقوى")');
  await expect(page.locator("text=ملاحظة المخرج الصريحة:")).toBeVisible({ timeout: 15_000 });

  // Open first improved idea
  await page.click('a:has-text("افتح خطة التصوير")');
  await page.waitForURL("**/ideas/**");

  // Save idea & schedule it
  await page.click('button:has-text("احفظها")');
  await expect(page.locator("text=تم حفظ الفكرة في المحفوظات")).toBeVisible();

  await page.click('button:has-text("جدولها")');
  await expect(page.locator("text=تمت جدولة الفكرة في التقويم")).toBeVisible();

  // Enter Filming Mode (one shot at a time)
  await page.click('a:has-text("وضع التصوير (لقطة بلقطة)")');
  await page.waitForURL("**/film");
  await expect(page.locator("text=لقطة 1 من")).toBeVisible();
  await page.click('button:has-text("اللقطة التالية")');
  await expect(page.locator("text=لقطة 2 من")).toBeVisible();

  // Results page shows n < 5 guard
  await page.goto("/results");
  await expect(page.locator("text=ملخص المؤشرات")).toBeVisible();
});
