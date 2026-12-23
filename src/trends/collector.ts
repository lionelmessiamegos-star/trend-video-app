import crypto from "node:crypto";
import { and, desc, eq, gte, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, sourceRuns, sources, trendObservations, trends } from "@/db/schema";
import { areTrendsDuplicate, buildCanonicalKey } from "./dedup";
import { evaluateContentSafety } from "./safety";
import { computeTrendScore } from "./scoring";
import { googleNewsRssPlugin } from "./plugins/google-news-rss";
import { googleTrendsRssPlugin } from "./plugins/google-trends-rss";
import { wikimediaPageviewsPlugin } from "./plugins/wikimedia-pageviews";
import { youtubePublicPlugin } from "./plugins/youtube-public";
import { youtubeDataApiPlugin } from "./plugins/youtube-data-api";
import { paidSocialStubPlugin } from "./plugins/paid-social-stub";
import type { FetchLike, NormalizedTrendSignal, TrendSourcePlugin } from "./plugins/types";

export const PLUGIN_REGISTRY: Record<string, TrendSourcePlugin> = {
  google_trends_rss: googleTrendsRssPlugin,
  google_news_rss: googleNewsRssPlugin,
  wikimedia_pageviews: wikimediaPageviewsPlugin,
  youtube_public: youtubePublicPlugin,
  youtube_data_api: youtubeDataApiPlugin,
  paid_social_provider: paidSocialStubPlugin,
};

export interface CollectionRunSummary {
  ranSources: number;
  succeededSources: number;
  failedSources: Array<{ sourceId: string; error: string }>;
  totalFetched: number;
  totalCreated: number;
  totalMerged: number;
  totalCostUsd: number;
}

export function ingestNormalizedSignal(
  sourceId: string,
  sourceName: string,
  reliabilityWeight: number,
  signal: NormalizedTrendSignal
): { created: boolean; trendId: string } {
  const db = getDb();
  const now = Date.now();
  const safety = evaluateContentSafety(`${signal.title} ${signal.description}`);
  const mergedFlags = Array.from(new Set([...(signal.safetyFlags ?? []), ...safety.flags]));

  // Look for recent non-expired trends with the same dataOrigin to merge duplicates cleanly
  const candidates = db
    .select()
    .from(trends)
    .where(and(ne(trends.stage, "expired"), eq(trends.dataOrigin, signal.dataOrigin)))
    .orderBy(desc(trends.lastSeenAt))
    .limit(200)
    .all();

  const match = candidates.find((c) => areTrendsDuplicate(c.title, signal.title));

  if (match) {
    const aliases: string[] = JSON.parse(match.aliasesJson || "[]");
    if (signal.title !== match.title && !aliases.includes(signal.title)) {
      aliases.push(signal.title);
    }
    const platforms = Array.from(
      new Set([...JSON.parse(match.platformsJson || "[]"), ...signal.platforms])
    );
    const niches = Array.from(
      new Set([...JSON.parse(match.nichesJson || "[]"), ...signal.niches])
    );
    const examples = Array.from(
      new Set([...JSON.parse(match.examplesJson || "[]"), ...signal.examples])
    ).slice(0, 6);

    const sourceLinks = JSON.parse(match.sourceLinksJson || "[]") as Array<{
      sourceId: string;
      sourceName: string;
      url: string | null;
      collectedAt: string;
    }>;
    sourceLinks.unshift({
      sourceId,
      sourceName,
      url: signal.url,
      collectedAt: new Date(signal.observedAt).toISOString(),
    });

    db.insert(trendObservations)
      .values({
        id: crypto.randomUUID(),
        trendId: match.id,
        sourceId,
        rawTitle: signal.title,
        url: signal.url,
        metricValue: signal.metricValue,
        metricLabel: signal.metricLabel,
        creatorCount: signal.creatorCount,
        observedAt: signal.observedAt,
        dataOrigin: signal.dataOrigin,
      })
      .run();

    const allObs = db
      .select()
      .from(trendObservations)
      .where(eq(trendObservations.trendId, match.id))
      .all();

    const distinctSources = new Set(allObs.map((o) => o.sourceId)).size;
    const distinctCreators = allObs.reduce((acc, o) => acc + o.creatorCount, 0);
    const firstSeenAt = Math.min(match.firstSeenAt, signal.observedAt);
    const lastSeenAt = Math.max(match.lastSeenAt, signal.observedAt);

    const scored = computeTrendScore({
      firstSeenAt,
      lastSeenAt,
      observationCount: allObs.length,
      distinctCreators,
      distinctPlatforms: platforms.length,
      distinctSources,
      avgSourceReliability: reliabilityWeight,
      nowMs: now,
    });

    const combinedFlags = Array.from(
      new Set([...JSON.parse(match.safetyFlagsJson || "[]"), ...mergedFlags])
    );

    db.update(trends)
      .set({
        aliasesJson: JSON.stringify(aliases.slice(0, 10)),
        platformsJson: JSON.stringify(platforms),
        nichesJson: JSON.stringify(niches),
        examplesJson: JSON.stringify(examples),
        sourceLinksJson: JSON.stringify(sourceLinks.slice(0, 12)),
        firstSeenAt,
        lastSeenAt,
        confidence: scored.confidence,
        score: scored.totalScore,
        scoreBreakdownJson: JSON.stringify(scored),
        stage: scored.stage,
        safetyFlagsJson: JSON.stringify(combinedFlags),
        requiresHumanReview: match.requiresHumanReview || (safety.requiresHumanReview ? 1 : 0),
        isBlocked: match.isBlocked || (safety.isBlocked ? 1 : 0),
        updatedAt: now,
      })
      .where(eq(trends.id, match.id))
      .run();

    return { created: false, trendId: match.id };
  }

  // Create new trend
  const trendId = crypto.randomUUID();
  const scored = computeTrendScore({
    firstSeenAt: signal.observedAt,
    lastSeenAt: signal.observedAt,
    observationCount: 1,
    distinctCreators: signal.creatorCount,
    distinctPlatforms: Math.max(1, signal.platforms.length),
    distinctSources: 1,
    avgSourceReliability: reliabilityWeight,
    nowMs: now,
  });

  db.insert(trends)
    .values({
      id: trendId,
      type: signal.type,
      title: signal.title,
      normalizedKey: buildCanonicalKey(signal.title),
      aliasesJson: "[]",
      description: signal.description,
      examplesJson: JSON.stringify(signal.examples),
      platformsJson: JSON.stringify(signal.platforms),
      country: signal.country,
      language: signal.language,
      nichesJson: JSON.stringify(signal.niches),
      firstSeenAt: signal.observedAt,
      lastSeenAt: signal.observedAt,
      sourceLinksJson: JSON.stringify([
        {
          sourceId,
          sourceName,
          url: signal.url,
          collectedAt: new Date(signal.observedAt).toISOString(),
        },
      ]),
      confidence: scored.confidence,
      score: scored.totalScore,
      scoreBreakdownJson: JSON.stringify(scored),
      stage: scored.stage,
      safetyFlagsJson: JSON.stringify(mergedFlags),
      requiresHumanReview: safety.requiresHumanReview ? 1 : 0,
      isBlocked: safety.isBlocked ? 1 : 0,
      dataOrigin: signal.dataOrigin,
      memeDetailsJson: null,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(trendObservations)
    .values({
      id: crypto.randomUUID(),
      trendId,
      sourceId,
      rawTitle: signal.title,
      url: signal.url,
      metricValue: signal.metricValue,
      metricLabel: signal.metricLabel,
      creatorCount: signal.creatorCount,
      observedAt: signal.observedAt,
      dataOrigin: signal.dataOrigin,
    })
    .run();

  return { created: true, trendId };
}

export async function runTrendCollection(opts?: {
  sourceIds?: string[];
  force?: boolean;
  maxCostUsd?: number;
  fetchImpl?: FetchLike;
}): Promise<CollectionRunSummary> {
  const db = getDb();
  const maxCost = opts?.maxCostUsd ?? 0.5;
  let runningCost = 0;

  const allSources = db.select().from(sources).all();
  const targets = allSources.filter((s) => {
    if (!PLUGIN_REGISTRY[s.id]) return false;
    if (opts?.sourceIds && opts.sourceIds.length > 0) {
      return opts.sourceIds.includes(s.id);
    }
    return s.enabled === 1;
  });

  const summary: CollectionRunSummary = {
    ranSources: 0,
    succeededSources: 0,
    failedSources: [],
    totalFetched: 0,
    totalCreated: 0,
    totalMerged: 0,
    totalCostUsd: 0,
  };

  for (const src of targets) {
    const plugin = PLUGIN_REGISTRY[src.id];
    if (!plugin) continue;

    // Key check
    if (src.requiresKey === 1 && src.keyEnvVar && !process.env[src.keyEnvVar]) {
      db.update(sources)
        .set({ lastStatus: "disabled", lastError: `مفتاح ${src.keyEnvVar} غير مضاف` })
        .where(eq(sources.id, src.id))
        .run();
      continue;
    }

    // Cost guard
    if (runningCost + src.costPerRunUsd > maxCost) {
      summary.failedSources.push({
        sourceId: src.id,
        error: "تجاوز حد التكلفة المسموح للجولة",
      });
      continue;
    }

    // Hourly rate-limit check unless forced
    if (!opts?.force) {
      const oneHourAgo = Date.now() - 3600_000;
      const recentRuns = db
        .select()
        .from(sourceRuns)
        .where(and(eq(sourceRuns.sourceId, src.id), gte(sourceRuns.startedAt, oneHourAgo)))
        .all();
      if (recentRuns.length >= src.rateLimitPerHour) {
        continue;
      }
    }

    summary.ranSources += 1;
    const runId = crypto.randomUUID();
    const startedAt = Date.now();
    db.insert(sourceRuns)
      .values({
        id: runId,
        sourceId: src.id,
        status: "running",
        startedAt,
      })
      .run();

    try {
      const config = JSON.parse(src.configJson || "{}") as Record<string, unknown>;
      const signals = await plugin.fetchAndNormalize(config, opts?.fetchImpl);

      let created = 0;
      let merged = 0;
      for (const sig of signals) {
        const res = ingestNormalizedSignal(src.id, src.name, src.reliabilityWeight, sig);
        if (res.created) created += 1;
        else merged += 1;
      }

      const finishedAt = Date.now();
      runningCost += src.costPerRunUsd;

      db.update(sourceRuns)
        .set({
          status: "success",
          itemsFetched: signals.length,
          itemsCreated: created,
          itemsMerged: merged,
          costUsd: src.costPerRunUsd,
          durationMs: finishedAt - startedAt,
          finishedAt,
        })
        .where(eq(sourceRuns.id, runId))
        .run();

      db.update(sources)
        .set({
          lastRunAt: finishedAt,
          lastStatus: "ok",
          lastError: null,
        })
        .where(eq(sources.id, src.id))
        .run();

      summary.succeededSources += 1;
      summary.totalFetched += signals.length;
      summary.totalCreated += created;
      summary.totalMerged += merged;
      summary.totalCostUsd += src.costPerRunUsd;
    } catch (err) {
      const finishedAt = Date.now();
      const msg = err instanceof Error ? err.message : String(err);
      db.update(sourceRuns)
        .set({
          status: "error",
          durationMs: finishedAt - startedAt,
          errorMessage: msg,
          finishedAt,
        })
        .where(eq(sourceRuns.id, runId))
        .run();

      db.update(sources)
        .set({
          lastRunAt: finishedAt,
          lastStatus: "error",
          lastError: msg,
        })
        .where(eq(sources.id, src.id))
        .run();

      summary.failedSources.push({ sourceId: src.id, error: msg });
    }
  }

  db.insert(appSettings)
    .values({ key: "last_global_collect_at", value: String(Date.now()), updatedAt: Date.now() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value: String(Date.now()), updatedAt: Date.now() },
    })
    .run();

  return summary;
}

let inFlightCollection: Promise<CollectionRunSummary> | null = null;

export async function ensureFreshTrendsCache(): Promise<CollectionRunSummary | null> {
  const db = getDb();
  const intervalSetting = db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, "trend_collect_interval_minutes"))
    .get();
  const lastRunSetting = db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, "last_global_collect_at"))
    .get();

  const intervalMs = Number(intervalSetting?.value ?? 180) * 60_000;
  const lastRunMs = Number(lastRunSetting?.value ?? 0);

  if (Date.now() - lastRunMs < intervalMs) {
    return null;
  }

  if (!inFlightCollection) {
    inFlightCollection = runTrendCollection().finally(() => {
      inFlightCollection = null;
    });
  }
  return inFlightCollection;
}
