import { expect, test } from "@playwright/test";

test("New user flow: add own Gemini API key, select latest model, persist, export safely, delete", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  const uniqueEmail = `newuser-gemini-${Date.now()}@test.local`;
  const fakeKey = "AIzaSyNewUserTestKey00001234567890";

  // 1. Signup as a brand-new user
  await page.goto("/signup");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.fill("#signup-name", "أحمد مجرب جديد");
  await page.fill("#signup-email", uniqueEmail);
  await page.fill("#signup-password", "StrongPass123!");
  await page.click('button[type="submit"]');
  await page.waitForURL("**/onboarding");

  // 2. Complete onboarding
  await page.fill("#ob-niche", "وصفات أكل سريعة واقتصادية");
  await page.fill("#ob-audience", "طلاب وموظفين في مصر");
  await page.click('button:has-text("التالي")');
  await page.click('button:has-text("التالي")');
  await page.click('button:has-text("التالي")');
  await page.click('button:has-text("احفظ وروح لأفكار اليوم")');
  await page.waitForURL("**/");

  // 3. Home shows Mock AI banner with link to Gemini settings
  const settingsLink = page.locator('a[href="/settings#gemini-settings"]').first();
  await expect(settingsLink).toBeVisible({ timeout: 10_000 });
  await settingsLink.click();
  await page.waitForURL("**/settings**");

  // 4. Verify initial state in Settings
  await expect(page.getByTestId("gemini-status-badge")).toContainText("وضع المحاكاة");
  const modelSelect = page.locator("#gemini-model-select");
  await expect(modelSelect).toBeVisible();
  const optionValues = await modelSelect.locator("option").evaluateAll((opts) =>
    opts.map((o) => (o as HTMLOptionElement).value)
  );
  expect(optionValues).toContain("gemini-3.8-flash");
  expect(optionValues).toContain("gemini-3.1-pro-preview");
  expect(optionValues).toContain("gemini-3.5-flash");
  expect(optionValues).toContain("gemini-3.1-flash-lite");
  expect(optionValues).toContain("gemini-2.5-flash");

  // 5. Reject too-short key cleanly
  await page.fill("#gemini-api-key-input", "shortkey");
  await page.click('button:has-text("حفظ إعدادات Gemini")');
  await expect(page.getByTestId("gemini-feedback")).toContainText("قصيراً جداً");

  // 6. Enter full key, verify show/hide toggle, pick latest model, and save
  await page.fill("#gemini-api-key-input", fakeKey);
  await expect(page.locator("#gemini-api-key-input")).toHaveAttribute("type", "password");
  await page.click('button[aria-label="إظهار المفتاح"]');
  await expect(page.locator("#gemini-api-key-input")).toHaveAttribute("type", "text");
  await page.click('button[aria-label="إخفاء المفتاح"]');
  await expect(page.locator("#gemini-api-key-input")).toHaveAttribute("type", "password");

  await modelSelect.selectOption("gemini-3.1-pro-preview");
  await page.click('button:has-text("حفظ إعدادات Gemini")');

  await expect(page.getByTestId("gemini-feedback")).toContainText("تم حفظ مفتاح Gemini API");
  await expect(page.getByTestId("gemini-status-badge")).toContainText("مفعّل بمفتاحك الخاص");
  await expect(page.getByTestId("saved-key-hint")).toContainText("AIza••••7890");
  await expect(page.locator("#gemini-api-key-input")).toHaveValue("");

  // Check mobile layout has no horizontal overflow
  const hasHorizontalOverflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > document.documentElement.clientWidth + 2;
  });
  expect(hasHorizontalOverflow).toBe(false);

  // 7. Reload Settings and confirm persistence WITHOUT leaking raw key
  await page.reload();
  await expect(page.getByTestId("gemini-status-badge")).toContainText("مفعّل بمفتاحك الخاص");
  await expect(page.getByTestId("saved-key-hint")).toContainText("AIza••••7890");
  await expect(page.locator("#gemini-model-select")).toHaveValue("gemini-3.1-pro-preview");
  const htmlContent = await page.content();
  expect(htmlContent).not.toContain(fakeKey);

  // 8. Verify API response and data export never expose raw key
  const aiSettingsRes = await page.request.get("/api/account/ai-settings");
  expect(aiSettingsRes.ok()).toBe(true);
  const aiSettingsText = await aiSettingsRes.text();
  expect(aiSettingsText).not.toContain(fakeKey);
  expect(aiSettingsText).toContain("AIza••••7890");

  const exportRes = await page.request.get("/api/profiles/export");
  expect(exportRes.ok()).toBe(true);
  const exportText = await exportRes.text();
  expect(exportText).not.toContain(fakeKey);
  expect(exportText).not.toContain("geminiApiKeyEnc");
  expect(exportText).toContain("AIza••••7890");

  // 9. Update model only (without re-entering key) and verify key stays intact
  await page.locator("#gemini-model-select").selectOption("gemini-3.8-flash");
  await page.click('button:has-text("حفظ إعدادات Gemini")');
  await expect(page.getByTestId("gemini-feedback")).toContainText("gemini-3.8-flash");
  await expect(page.getByTestId("saved-key-hint")).toContainText("AIza••••7890");

  // 10. Navigate back to Home and confirm active user-key banner displays selected model
  await page.goto("/");
  await expect(page.locator("text=التوليد الحي مفعّل بمفتاحك الخاص")).toBeVisible();
  await expect(page.locator("text=gemini-3.8-flash")).toBeVisible();

  // 11. Test graceful error when clicking fetch models with a fake key
  await page.goto("/settings");
  await page.click('button:has-text("فحص المفتاح وجلب أحدث الموديلات")');
  await expect(page.getByTestId("gemini-feedback")).toBeVisible({ timeout: 15_000 });
  const checkMsg = await page.getByTestId("gemini-feedback").textContent();
  expect(checkMsg).not.toContain(fakeKey);

  // 12. Delete saved key and verify reset to Mock AI
  await page.click('button:has-text("حذف المفتاح")');
  await page.click('button:has-text("تأكيد حذف المفتاح")');
  await expect(page.getByTestId("gemini-status-badge")).toContainText("وضع المحاكاة");
  await expect(page.getByTestId("saved-key-hint")).toHaveCount(0);

  expect(pageErrors).toEqual([]);
  // Filter expected 400 validation errors from intentional short-key test
  const unexpectedConsoleErrors = consoleErrors.filter(
    (msg) => !msg.includes("400") && !msg.includes("Bad Request")
  );
  expect(unexpectedConsoleErrors).toEqual([]);
});
