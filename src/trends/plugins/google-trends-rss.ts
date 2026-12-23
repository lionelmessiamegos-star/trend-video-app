import { XMLParser } from "fast-xml-parser";
import { sanitizeUntrustedText } from "../safety";
import type { FetchLike, NormalizedTrendSignal, TrendSourcePlugin } from "./types";

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
});

function parseApproxTraffic(raw: unknown): number | null {
  if (!raw) return null;
  const digits = String(raw).replace(/[^\d]/g, "");
  return digits ? Number(digits) : null;
}

export const googleTrendsRssPlugin: TrendSourcePlugin = {
  id: "google_trends_rss",
  name: "Google Trends مصر (RSS يومي)",
  kind: "rss",
  requiresKey: false,
  costPerRunUsd: 0,
  rateLimitPerHour: 12,
  reliabilityWeight: 0.9,

  async fetchAndNormalize(config, fetchImpl: FetchLike = fetch) {
    const geo = typeof config.geo === "string" ? config.geo : "EG";
    const url = `https://trends.google.com/trending/rss?geo=${encodeURIComponent(geo)}`;
    const res = await fetchImpl(url, {
      headers: { "User-Agent": "TrendShotApp/1.0 (+https://localhost)" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      throw new Error(`Google Trends RSS HTTP ${res.status}`);
    }
    const xml = await res.text();
    const parsed = parser.parse(xml);
    const rawItems = parsed?.rss?.channel?.item;
    const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

    const signals: NormalizedTrendSignal[] = [];
    for (const item of items.slice(0, 20)) {
      const title = sanitizeUntrustedText(String(item.title || ""), 160);
      if (!title) continue;

      const traffic = parseApproxTraffic(item.approx_traffic);
      const newsItems = Array.isArray(item.news_item)
        ? item.news_item
        : item.news_item
          ? [item.news_item]
          : [];
      const firstNews = newsItems[0];
      const newsHeadline = firstNews?.news_item_title
        ? sanitizeUntrustedText(String(firstNews.news_item_title), 220)
        : "";
      const newsUrl =
        typeof firstNews?.news_item_url === "string"
          ? firstNews.news_item_url
          : typeof item.link === "string"
            ? item.link
            : url;

      const pubMs = item.pubDate ? Date.parse(String(item.pubDate)) : Date.now();
      const observedAt = Number.isFinite(pubMs) ? pubMs : Date.now();

      signals.push({
        type: "topic",
        title,
        description: newsHeadline
          ? `بحث صاعد في ${geo}: ${newsHeadline}`
          : `موضوع بحث متصاعد حالياً في ${geo} حسب Google Trends.`,
        examples: newsHeadline ? [newsHeadline] : [],
        platforms: ["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"],
        country: geo,
        language: /[\u0600-\u06FF]/.test(title) ? "ar" : "en",
        niches: ["أخبار وتريندات", "عام"],
        url: newsUrl,
        metricValue: traffic,
        metricLabel: traffic ? `حجم بحث تقريبي +${traffic.toLocaleString("en-US")}` : "بحث متصاعد",
        creatorCount: 2,
        observedAt,
        dataOrigin: "real",
      });
    }
    return signals;
  },

  async healthCheck(config, fetchImpl: FetchLike = fetch) {
    const start = Date.now();
    try {
      const geo = typeof config.geo === "string" ? config.geo : "EG";
      const res = await fetchImpl(`https://trends.google.com/trending/rss?geo=${geo}`, {
        signal: AbortSignal.timeout(6000),
      });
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
