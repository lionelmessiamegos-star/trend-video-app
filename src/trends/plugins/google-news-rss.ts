import { XMLParser } from "fast-xml-parser";
import { sanitizeUntrustedText } from "../safety";
import type { FetchLike, NormalizedTrendSignal, TrendSourcePlugin } from "./types";

const parser = new XMLParser({ ignoreAttributes: false });

export const googleNewsRssPlugin: TrendSourcePlugin = {
  id: "google_news_rss",
  name: "أخبار جوجل مصر بالعربية (RSS)",
  kind: "rss",
  requiresKey: false,
  costPerRunUsd: 0,
  rateLimitPerHour: 12,
  reliabilityWeight: 0.85,

  async fetchAndNormalize(config, fetchImpl: FetchLike = fetch) {
    const hl = typeof config.hl === "string" ? config.hl : "ar";
    const gl = typeof config.gl === "string" ? config.gl : "EG";
    const ceid = typeof config.ceid === "string" ? config.ceid : `${gl}:${hl}`;
    const url = `https://news.google.com/rss?hl=${encodeURIComponent(hl)}&gl=${encodeURIComponent(
      gl
    )}&ceid=${encodeURIComponent(ceid)}`;

    const res = await fetchImpl(url, {
      headers: { "User-Agent": "TrendShotApp/1.0 (+https://localhost)" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Google News RSS HTTP ${res.status}`);

    const xml = await res.text();
    const parsed = parser.parse(xml);
    const rawItems = parsed?.rss?.channel?.item;
    const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

    const signals: NormalizedTrendSignal[] = [];
    for (const item of items.slice(0, 18)) {
      const fullTitle = sanitizeUntrustedText(String(item.title || ""), 180);
      if (!fullTitle) continue;
      // Google News titles often end with " - SourceName"
      const dashIdx = fullTitle.lastIndexOf(" - ");
      const cleanTitle = dashIdx > 8 ? fullTitle.slice(0, dashIdx).trim() : fullTitle;
      const publisher = dashIdx > 8 ? fullTitle.slice(dashIdx + 3).trim() : "أخبار جوجل";

      const pubMs = item.pubDate ? Date.parse(String(item.pubDate)) : Date.now();
      const observedAt = Number.isFinite(pubMs) ? pubMs : Date.now();

      signals.push({
        type: "event",
        title: cleanTitle,
        description: `حديث متداول في مصر عبر ${publisher}: ${cleanTitle}`,
        examples: [fullTitle],
        platforms: ["tiktok", "facebook_reels", "youtube_shorts"],
        country: gl,
        language: hl,
        niches: ["أخبار", "رأي عام", "مجتمع"],
        url: typeof item.link === "string" ? item.link : url,
        metricValue: null,
        metricLabel: `منشور إخباري (${publisher})`,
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
      const gl = typeof config.gl === "string" ? config.gl : "EG";
      const res = await fetchImpl(`https://news.google.com/rss?hl=ar&gl=${gl}&ceid=${gl}:ar`, {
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
