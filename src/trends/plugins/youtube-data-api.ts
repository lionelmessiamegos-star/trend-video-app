import { sanitizeUntrustedText } from "../safety";
import type { FetchLike, NormalizedTrendSignal, TrendSourcePlugin } from "./types";

export const youtubeDataApiPlugin: TrendSourcePlugin = {
  id: "youtube_data_api",
  name: "YouTube Data API v3 (الأكثر رواجاً في مصر)",
  kind: "rest_api",
  requiresKey: true,
  keyEnvVar: "YOUTUBE_API_KEY",
  costPerRunUsd: 0, // Free quota: 1 unit out of 10,000 daily units
  rateLimitPerHour: 30,
  reliabilityWeight: 0.95,

  async fetchAndNormalize(config, fetchImpl: FetchLike = fetch) {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) {
      throw new Error("YOUTUBE_API_KEY غير مضبوط في متغيرات البيئة");
    }
    const regionCode = typeof config.regionCode === "string" ? config.regionCode : "EG";
    const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=${encodeURIComponent(
      regionCode
    )}&maxResults=15&key=${encodeURIComponent(key)}`;

    const res = await fetchImpl(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      throw new Error(`YouTube Data API HTTP ${res.status}`);
    }
    const json = await res.json();
    const items = Array.isArray(json.items) ? json.items : [];

    return items.map((item: {
      id: string;
      snippet?: { title?: string; channelTitle?: string; publishedAt?: string };
      statistics?: { viewCount?: string };
    }): NormalizedTrendSignal => {
      const title = sanitizeUntrustedText(item.snippet?.title || "", 160);
      const channel = sanitizeUntrustedText(item.snippet?.channelTitle || "", 80);
      const views = Number(item.statistics?.viewCount || 0);
      const pubMs = item.snippet?.publishedAt ? Date.parse(item.snippet.publishedAt) : Date.now();

      return {
        type: "topic",
        title,
        description: `فيديو رائج في ${regionCode} عبر قناة ${channel}`,
        examples: [title],
        platforms: ["youtube_shorts"],
        country: regionCode,
        language: /[\u0600-\u06FF]/.test(title) ? "ar" : "en",
        niches: ["فيديو رائج"],
        url: `https://www.youtube.com/watch?v=${item.id}`,
        metricValue: views || null,
        metricLabel: views ? `${views.toLocaleString("en-US")} مشاهدة (YouTube Most Popular)` : null,
        creatorCount: 1,
        observedAt: Number.isFinite(pubMs) ? pubMs : Date.now(),
        dataOrigin: "real",
      };
    });
  },

  async healthCheck() {
    if (!process.env.YOUTUBE_API_KEY) {
      return { ok: false, message: "مفتاح YOUTUBE_API_KEY غير مضاف (معطل)", latencyMs: 0 };
    }
    return { ok: true, message: "المفتاح مضبوط وجاهز", latencyMs: 1 };
  },
};
