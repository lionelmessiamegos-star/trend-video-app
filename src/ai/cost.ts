import crypto from "node:crypto";
import { and, gte, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, usageRecords } from "@/db/schema";

// Verified reference prices per 1M tokens (USD) from current official provider docs (2026-12)
export const MODEL_PRICING_PER_1M: Record<string, { input: number; output: number }> = {
  // Google Gemini
  "gemini-2.5-flash": { input: 0.30, output: 2.50 },
  "gemini-2.5-flash-lite": { input: 0.10, output: 0.40 },
  "gemini-2.5-pro": { input: 1.25, output: 10.00 },
  "gemini-3.1-flash-lite": { input: 0.15, output: 0.60 },
  "gemini-3.5-flash": { input: 0.75, output: 3.75 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75 },
  "gemini-3.1-pro": { input: 2.00, output: 12.00 },
  "gemini-3.1-pro-preview": { input: 2.00, output: 12.00 },
  // OpenAI
  "gpt-4o-mini": { input: 0.15, output: 0.60 },
  "gpt-4o": { input: 2.50, output: 10.00 },
  "gpt-4.1": { input: 2.00, output: 8.00 },
  "gpt-5": { input: 1.25, output: 10.00 },
  // Anthropic
  "claude-3-5-haiku-latest": { input: 0.80, output: 4.00 },
  "claude-haiku-4-5": { input: 0.80, output: 4.00 },
  "claude-sonnet-4-20250514": { input: 3.00, output: 15.00 },
  // Mock
  "mock-egyptian-studio-v1": { input: 0, output: 0 },
};

export function estimateCallCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rate = MODEL_PRICING_PER_1M[model] ?? { input: 1.0, output: 4.0 };
  const cost = (inputTokens / 1_000_000) * rate.input + (outputTokens / 1_000_000) * rate.output;
  return Number(cost.toFixed(6));
}

export interface SpendingStatus {
  dailySpentUsd: number;
  monthlySpentUsd: number;
  dailyLimitUsd: number;
  monthlyLimitUsd: number;
  dailyExceeded: boolean;
  monthlyExceeded: boolean;
  blocked: boolean;
}

export function getSpendingStatus(): SpendingStatus {
  const db = getDb();
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

  const dailyRow = db
    .select({ total: sql<number>`coalesce(sum(${usageRecords.costUsd}), 0)` })
    .from(usageRecords)
    .where(and(gte(usageRecords.createdAt, startOfDay)))
    .get();

  const monthlyRow = db
    .select({ total: sql<number>`coalesce(sum(${usageRecords.costUsd}), 0)` })
    .from(usageRecords)
    .where(and(gte(usageRecords.createdAt, startOfMonth)))
    .get();

  const dailySetting = db
    .select()
    .from(appSettings)
    .where(sql`${appSettings.key} = 'ai_daily_limit_usd'`)
    .get();
  const monthlySetting = db
    .select()
    .from(appSettings)
    .where(sql`${appSettings.key} = 'ai_monthly_limit_usd'`)
    .get();

  const dailyLimitUsd = Number(dailySetting?.value ?? process.env.AI_DAILY_LIMIT_USD ?? 2.0);
  const monthlyLimitUsd = Number(monthlySetting?.value ?? process.env.AI_MONTHLY_LIMIT_USD ?? 25.0);
  const dailySpentUsd = Number((dailyRow?.total ?? 0).toFixed(4));
  const monthlySpentUsd = Number((monthlyRow?.total ?? 0).toFixed(4));

  const dailyExceeded = dailyLimitUsd > 0 && dailySpentUsd >= dailyLimitUsd;
  const monthlyExceeded = monthlyLimitUsd > 0 && monthlySpentUsd >= monthlyLimitUsd;

  return {
    dailySpentUsd,
    monthlySpentUsd,
    dailyLimitUsd,
    monthlyLimitUsd,
    dailyExceeded,
    monthlyExceeded,
    blocked: dailyExceeded || monthlyExceeded,
  };
}

export function recordAIUsage(input: {
  userId?: string;
  profileId?: string;
  operation: string;
  provider: string;
  model: string;
  tier: "fast" | "strong" | "mock";
  promptVersion: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  success: boolean;
  errorMessage?: string;
}): void {
  const db = getDb();
  db.insert(usageRecords)
    .values({
      id: crypto.randomUUID(),
      userId: input.userId ?? null,
      profileId: input.profileId ?? null,
      operation: input.operation,
      provider: input.provider,
      model: input.model,
      tier: input.tier,
      promptVersion: input.promptVersion,
      inputTokens: input.inputTokens,
      outputTokens: input.outputTokens,
      costUsd: input.costUsd,
      latencyMs: input.latencyMs,
      success: input.success ? 1 : 0,
      errorMessage: input.errorMessage ?? null,
      createdAt: Date.now(),
    })
    .run();
}
