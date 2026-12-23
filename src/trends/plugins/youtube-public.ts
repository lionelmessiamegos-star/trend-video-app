import { XMLParser } from "fast-xml-parser";
import { sanitizeUntrustedText } from "../safety";
import type { FetchLike, NormalizedTrendSignal, TrendSourcePlugin } from "./types";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@_" });

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export const youtubePublicPlugin: TrendSourcePlugin = {
  id: "youtube_public",
  name: "يوتيوب (RSS عام + oEmbed مجاني)",
  kind: "oembed",
  requiresKey: false,
  costPerRunUsd: 0,
  rateLimitPerHour: 20,
  reliabilityWeight: 0.85,

  async fetchAndNormalize(config, fetchImpl: FetchLike = fetch) {
    const channels = Array.isArray(config.channels)
      ? (config.channels as string[]).filter((c) => typeof c === "string" && c.trim())
      : [];

    if (channels.length === 0) {
      return [];
    }

    const signals: NormalizedTrendSignal[] = [];

    for (const channelId of channels.slice(0, 6)) {
      const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(
        channelId
      )}`;
      const res = await fetchImpl(feedUrl, {
        headers: { "User-Agent": "TrendShotApp/1.0" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;

      const xml = await res.text();
      const parsed = parser.parse(xml);
      const channelName = sanitizeUntrustedText(String(parsed?.feed?.title || channelId), 80);
      const rawEntries = parsed?.feed?.entry;
      const entries = Array.isArray(rawEntries) ? rawEntries : rawEntries ? [rawEntries] : [];

      const viewNums = entries
        .map((e) => Number(e?.["media:group"]?.["media:community"]?.["media:statistics"]?.["@_views"] ?? 0))
        .filter((n) => Number.isFinite(n) && n > 0);
      const med = median(viewNums);

      for (const entry of entries.slice(0, 5)) {
        const title = sanitizeUntrustedText(String(entry.title || ""), 160);
        if (!title) continue;
        const views = Number(
          entry?.["media:group"]?.["media:community"]?.["media:statistics"]?.["@_views"] ?? 0
        );
        const link =
          typeof entry?.link?.["@_href"] === "string"
            ? entry.link["@_href"]
            : `https://www.youtube.com/watch?v=${entry["yt:videoId"] || ""}`;
        const pubMs = entry.published ? Date.parse(String(entry.published)) : Date.now();
        const isOutlier = med > 0 && views >= med * 1.8;

        signals.push({
          type: "format",
          title,
          description: isOutlier
            ? `فيديو متفوق على متوسط القناة (${channelName}): حقق ${(views / med).toFixed(
                1
              )}x من متوسط مشاهدات القناة.`
            : `فيديو حديث من قناة ${channelName} على يوتيوب.`,
          examples: [title],
          platforms: ["youtube_shorts"],
          country: "EG",
          language: /[\u0600-\u06FF]/.test(title) ? "ar" : "en",
          niches: ["فيديو يوتيوب"],
          url: link,
          metricValue: views || null,
          metricLabel: views
            ? `${views.toLocaleString("en-US")} مشاهدة${isOutlier ? " (أعلى من المتوسط)" : ""}`
            : "منشور حديث",
          creatorCount: 1,
          observedAt: Number.isFinite(pubMs) ? pubMs : Date.now(),
          dataOrigin: "real",
        });
      }
    }

    return signals;
  },

  async healthCheck(_config, fetchImpl: FetchLike = fetch) {
    const start = Date.now();
    try {
      const res = await fetchImpl(
        "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=dQw4w9WgXcQ&format=json",
        { signal: AbortSignal.timeout(6000) }
      );
      return {
        ok: res.ok,
        message: res.ok ? "خدمة oEmbed متاحة" : `HTTP ${res.status}`,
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
