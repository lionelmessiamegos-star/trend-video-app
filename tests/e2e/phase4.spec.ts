import { test, expect } from "@playwright/test";

test("Phase 4 admin dashboard works at mobile viewport (390x844)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Login as seeded admin
  await page.goto("/login");
  await page.getByLabel(/البريد الإلكتروني/i).fill("admin@trendshot.local");
  await page.getByLabel(/كلمة المرور/i).fill("AdminPass123!");
  await page.getByRole("button", { name: /دخول|تسجيل الدخول/i }).click();
  await page.waitForURL((url) => url.pathname === "/" || url.pathname === "/onboarding", {
    timeout: 15000,
  });

  // Navigate to /admin
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: /لوحة الإدارة والتحكم/i })).toBeVisible();
  await expect(page.getByText(/حالة محرك الذكاء الاصطناعي والإنفاق/i)).toBeVisible();

  // Switch through key tabs and verify content renders cleanly
  await page.getByRole("button", { name: /التريندات والميمز/i }).click();
  await expect(page.getByRole("button", { name: /إضافة تريند \/ ميم/i })).toBeVisible();

  await page.getByRole("button", { name: /قاعدة المعرفة/i }).click();
  await expect(page.getByText(/فحص المصادر الرسمية/i)).toBeVisible();

  await page.getByRole("button", { name: /قواعد المنصات/i }).click();
  await expect(page.getByRole("heading", { name: /تيك توك/i })).toBeVisible();

  await page.getByRole("button", { name: /التكاليف والحدود/i }).click();
  await expect(page.getByText(/الحد اليومي \(USD\)/i)).toBeVisible();

  await page.getByRole("button", { name: /المستخدمون/i }).click();
  await expect(page.getByText("admin@trendshot.local")).toBeVisible();

  await page.getByRole("button", { name: /سجل التدقيق/i }).click();
  await expect(page.getByRole("heading", { name: /سجل التدقيق/i })).toBeVisible();
});
