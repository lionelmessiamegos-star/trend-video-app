import type { results } from "@/db/schema";

type ResultRow = typeof results.$inferSelect;

export interface InsightsSummary {
  sampleSize: number;
  minSampleRequired: number;
  hasEnoughData: boolean;
  messageAr: string;
  avgViews: number | null;
  avgCompletionRate: number | null;
  bestPlatform: {
    platform: string;
    sampleCount: number;
    avgViews: number;
  } | null;
  highSaveShareRate: number | null;
}

const MIN_SAMPLE = 5;

const PLATFORM_AR: Record<string, string> = {
  tiktok: "تيك توك",
  instagram_reels: "إنستجرام ريلز",
  youtube_shorts: "يوتيوب شورتس",
  facebook_reels: "فيسبوك ريلز",
};

export function computeResultsInsights(rows: ResultRow[]): InsightsSummary {
  const n = rows.length;
  if (n < MIN_SAMPLE) {
    return {
      sampleSize: n,
      minSampleRequired: MIN_SAMPLE,
      hasEnoughData: false,
      messageAr:
        n === 0
          ? `لا توجد نتائج مسجلة بعد. سجّل نتائج ${MIN_SAMPLE} فيديوهات على الأقل عشان نقدر نطلع لك مؤشرات صادقة.`
          : `عندك ${n} من أصل ${MIN_SAMPLE} فيديوهات مطلوبة للاستنتاج. لا نبني أحكاماً من عينة صغيرة عشان مانضلكش.`,
      avgViews: null,
      avgCompletionRate: null,
      bestPlatform: null,
      highSaveShareRate: null,
    };
  }

  const totalViews = rows.reduce((s, r) => s + r.views, 0);
  const avgViews = Math.round(totalViews / n);

  const withComp = rows.filter((r) => typeof r.completionRate === "number" && r.completionRate !== null);
  const avgCompletionRate =
    withComp.length > 0
      ? Number(
          (
            withComp.reduce((s, r) => s + Number(r.completionRate ?? 0), 0) / withComp.length
          ).toFixed(1)
        )
      : null;

  const totalSharesSaves = rows.reduce((s, r) => s + r.shares + r.saves, 0);
  const highSaveShareRate =
    totalViews > 0 ? Number(((totalSharesSaves / totalViews) * 100).toFixed(2)) : 0;

  // Group by platform (only compare platforms with >= 2 samples, else note overall)
  const byPlat = new Map<string, { views: number; count: number }>();
  for (const r of rows) {
    const cur = byPlat.get(r.platform) ?? { views: 0, count: 0 };
    cur.views += r.views;
    cur.count += 1;
    byPlat.set(r.platform, cur);
  }

  let bestPlatform: InsightsSummary["bestPlatform"] = null;
  for (const [plat, stat] of byPlat.entries()) {
    const avg = Math.round(stat.views / stat.count);
    if (!bestPlatform || avg > bestPlatform.avgViews) {
      bestPlatform = {
        platform: PLATFORM_AR[plat] ?? plat,
        sampleCount: stat.count,
        avgViews: avg,
      };
    }
  }

  return {
    sampleSize: n,
    minSampleRequired: MIN_SAMPLE,
    hasEnoughData: true,
    messageAr: `تحليل مبني على عينة من ${n} فيديو مسجل (n = ${n}).`,
    avgViews,
    avgCompletionRate,
    bestPlatform,
    highSaveShareRate,
  };
}
