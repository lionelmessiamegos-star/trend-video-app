import type { SafetyFlag } from "../safety";

export type TrendType =
  | "topic"
  | "meme"
  | "sound"
  | "format"
  | "hashtag"
  | "challenge"
  | "event";

export interface NormalizedTrendSignal {
  type: TrendType;
  title: string;
  description: string;
  examples: string[];
  platforms: string[];
  country: string;
  language: string;
  niches: string[];
  url: string | null;
  metricValue: number | null;
  metricLabel: string | null;
  creatorCount: number;
  observedAt: number;
  safetyFlags?: SafetyFlag[];
  dataOrigin: "real" | "manual" | "mock";
}

export interface HealthCheckResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

export type FetchLike = typeof fetch;

export interface TrendSourcePlugin {
  id: string;
  name: string;
  kind: "rss" | "rest_api" | "oembed" | "manual" | "paid_optional";
  requiresKey: boolean;
  keyEnvVar?: string;
  costPerRunUsd: number;
  rateLimitPerHour: number;
  reliabilityWeight: number;
  fetchAndNormalize(
    config: Record<string, unknown>,
    fetchImpl?: FetchLike
  ): Promise<NormalizedTrendSignal[]>;
  healthCheck(config: Record<string, unknown>, fetchImpl?: FetchLike): Promise<HealthCheckResult>;
}
