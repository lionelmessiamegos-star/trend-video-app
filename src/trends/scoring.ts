export type TrendStage = "emerging" | "rising" | "peak" | "fading" | "expired";

export interface ScoreInputs {
  firstSeenAt: number;
  lastSeenAt: number;
  observationCount: number;
  distinctCreators: number;
  distinctPlatforms: number;
  distinctSources: number;
  avgSourceReliability: number; // 0..1
  growthRatio?: number; // recent vs earlier metric ratio (default 1)
  nowMs?: number;
}

export interface ScoreBreakdown {
  growthSpeed: number; // 0..100
  freshness: number; // 0..100
  creatorSpread: number; // 0..100
  platformSpread: number; // 0..100
  sourceReliability: number; // 0..100
  totalScore: number; // 0..100
  confidence: number; // 0..1
  stage: TrendStage;
  explanationAr: string;
}

export function computeTrendScore(input: ScoreInputs): ScoreBreakdown {
  const now = input.nowMs ?? Date.now();
  const hoursSinceLast = Math.max(0, (now - input.lastSeenAt) / (1000 * 60 * 60));
  const hoursSinceFirst = Math.max(1, (now - input.firstSeenAt) / (1000 * 60 * 60));

  // 1. Freshness (25%): half-life around 48h, near 0 after 14 days (336h)
  const freshnessRaw = Math.exp(-hoursSinceLast / 56);
  const freshness = Math.round(Math.max(0, Math.min(100, freshnessRaw * 100)));

  // 2. Growth speed (25%): observation density + growthRatio
  const velocityPerDay = input.observationCount / Math.max(0.25, hoursSinceFirst / 24);
  const ratioBoost = Math.min(2.5, Math.max(0.5, input.growthRatio ?? 1));
  const growthSpeed = Math.round(
    Math.min(100, Math.max(15, (Math.log2(1 + velocityPerDay * ratioBoost) / 3.2) * 100))
  );

  // 3. Creator spread (20%): 1 creator = 25, 5+ creators = 90-100
  const creatorSpread = Math.round(
    Math.min(100, 20 + Math.min(input.distinctCreators, 8) * 10)
  );

  // 4. Platform spread (15%): 1 platform = 30, 3+ = 90-100
  const platformSpread = Math.round(
    Math.min(100, 15 + Math.min(input.distinctPlatforms, 4) * 21)
  );

  // 5. Source reliability (15%) + multi-source bonus
  const multiSourceBonus = input.distinctSources > 1 ? 0.12 : 0;
  const rel = Math.max(0.1, Math.min(1, input.avgSourceReliability + multiSourceBonus));
  const sourceReliability = Math.round(rel * 100);

  const totalScore = Math.round(
    growthSpeed * 0.25 +
      freshness * 0.25 +
      creatorSpread * 0.2 +
      platformSpread * 0.15 +
      sourceReliability * 0.15
  );

  // Confidence reflects evidence strength (never pretend a weak 1-source signal is strong)
  const evidenceFactor = Math.min(1, (input.distinctSources * 0.35 + input.observationCount * 0.12));
  const confidence = Number(
    Math.max(0.2, Math.min(0.98, rel * 0.55 + evidenceFactor * 0.45)).toFixed(2)
  );

  let stage: TrendStage;
  if (hoursSinceLast > 14 * 24 || freshness < 10) {
    stage = "expired";
  } else if (hoursSinceLast > 5 * 24 || freshness < 32) {
    stage = "fading";
  } else if (totalScore >= 72 && input.distinctPlatforms >= 2 && input.distinctCreators >= 3) {
    stage = "peak";
  } else if (hoursSinceFirst <= 48 && input.distinctSources <= 2 && totalScore < 72) {
    stage = "emerging";
  } else {
    stage = "rising";
  }

  const stageArMap: Record<TrendStage, string> = {
    emerging: "صاعد في بدايته",
    rising: "بيكبر بسرعة",
    peak: "في ذروته",
    fading: "بيهدأ",
    expired: "منتهي",
  };

  const parts: string[] = [
    `التقييم ${totalScore}/100 (${stageArMap[stage]})`,
    `حداثة ${freshness}% (آخر رصد منذ ${hoursSinceLast < 1 ? "أقل من ساعة" : `${Math.round(hoursSinceLast)} ساعة`})`,
    `انتشار عبر ${input.distinctSources} مصدر و${input.distinctCreators} صناع محتوى`,
  ];
  if (confidence < 0.5) {
    parts.push("إشارة أولية (ثقة متوسطة/منخفضة) — يُفضل التحقق قبل الاستثمار الكبير");
  }

  return {
    growthSpeed,
    freshness,
    creatorSpread,
    platformSpread,
    sourceReliability,
    totalScore,
    confidence,
    stage,
    explanationAr: parts.join(" • "),
  };
}
