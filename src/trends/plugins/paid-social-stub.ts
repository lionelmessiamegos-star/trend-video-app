import type { TrendSourcePlugin } from "./types";

export const paidSocialStubPlugin: TrendSourcePlugin = {
  id: "paid_social_provider",
  name: "مزود بيانات سوشيال مدفوع (اختياري — معطل افتراضياً)",
  kind: "paid_optional",
  requiresKey: true,
  keyEnvVar: "PAID_SOCIAL_PROVIDER_KEY",
  costPerRunUsd: 0.15,
  rateLimitPerHour: 2,
  reliabilityWeight: 0.7,

  async fetchAndNormalize() {
    if (process.env.PAID_SOCIAL_PROVIDER_ENABLED !== "true") {
      throw new Error("المزود المدفوع معطل افتراضياً. راجع التحذير في لوحة المشرف قبل تفعيله.");
    }
    // Optional third-party endpoint integration point when explicitly enabled by user with key
    return [];
  },

  async healthCheck() {
    return {
      ok: false,
      message: "معطل افتراضياً (يتطلب اشتراكاً مدفوعاً ~15-49$/شهر ومراجعة شروط الاستخدام).",
      latencyMs: 0,
    };
  },
};
