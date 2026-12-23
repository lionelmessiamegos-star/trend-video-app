import { sanitizeUntrustedText } from "../safety";
import type { FetchLike, NormalizedTrendSignal, TrendSourcePlugin } from "./types";

const IGNORED_PREFIXES = ["الصفحة_الرئيسة", "خاص:", "ملف:", "ويكيبيديا:", "بوابة:", "Main_Page", "Special:"];

function getRecentDateParts(daysAgo = 2) {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  const yyyy = String(d.getUTCFullYear());
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return { yyyy, mm, dd, isoDay: `${yyyy}-${mm}-${dd}` };
}

export const wikimediaPageviewsPlugin: TrendSourcePlugin = {
  id: "wikimedia_pageviews",
  name: "ويكيبيديا العربية — الأكثر قراءة (REST API)",
  kind: "rest_api",
  requiresKey: false,
  costPerRunUsd: 0,
  rateLimitPerHour: 20,
  reliabilityWeight: 0.8,

  async fetchAndNormalize(config, fetchImpl: FetchLike = fetch) {
    const project = typeof config.project === "string" ? config.project : "ar.wikipedia.org";
    const { yyyy, mm, dd } = getRecentDateParts(2);
    const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${encodeURIComponent(
      project
    )}/all-access/${yyyy}/${mm}/${dd}`;

    const res = await fetchImpl(url, {
      headers: {
        "User-Agent": "TrendShotApp/1.0 (contact: local-dev@trendshot.local)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Wikimedia API HTTP ${res.status}`);

    const json = await res.json();
    const articles: Array<{ article: string; views: number; rank: number }> =
      json?.items?.[0]?.articles ?? [];

    const observedAt = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12, 0, 0);
    const signals: NormalizedTrendSignal[] = [];

    for (const art of articles) {
      if (signals.length >= 15) break;
      if (!art.article || IGNORED_PREFIXES.some((p) => art.article.startsWith(p))) continue;

      const readableTitle = sanitizeUntrustedText(art.article.replace(/_/g, " "), 140);
      if (!readableTitle) continue;

      signals.push({
        type: "topic",
        title: readableTitle,
        description: `موضوع يبحث عنه القراء العرب بكثافة على ويكيبيديا (${art.views.toLocaleString(
          "en-US"
        )} مشاهدة يوم ${yyyy}-${mm}-${dd}).`,
        examples: [`فيديو شرح سريع: من هو / ما هو ${readableTitle}؟`],
        platforms: ["youtube_shorts", "tiktok", "instagram_reels"],
        country: "EG",
        language: project.startsWith("ar") ? "ar" : "en",
        niches: ["تعليم", "معلومات عامة", "ثقافة"],
        url: `https://${project}/wiki/${encodeURIComponent(art.article)}`,
        metricValue: art.views,
        metricLabel: `${art.views.toLocaleString("en-US")} زيارة يومية (ترتيب #${art.rank})`,
        creatorCount: 1,
        observedAt,
        dataOrigin: "real",
      });
    }
    return signals;
  },

  async healthCheck(config, fetchImpl: FetchLike = fetch) {
    const start = Date.now();
    try {
      const project = typeof config.project === "string" ? config.project : "ar.wikipedia.org";
      const { yyyy, mm, dd } = getRecentDateParts(2);
      const res = await fetchImpl(
        `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${project}/all-access/${yyyy}/${mm}/${dd}`,
        {
          headers: { "User-Agent": "TrendShotApp/1.0" },
          signal: AbortSignal.timeout(6000),
        }
      );
      return {
        ok: res.ok,
        message: res.ok ? "متاح ويعمل" : `HTTP ${res.status}`,
        latencyMs: Date.now() - start,
      };
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : "خطأ اتصال",
        latencyMs: Date.now() - start,
      };
    }
  },
};
