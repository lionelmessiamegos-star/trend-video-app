import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getSpendingStatus } from "@/ai/cost";
import { detectConfiguredProvider } from "@/ai/providers/live";

const UpdateLimitsSchema = z.object({
  aiDailyLimitUsd: z.number().min(0).max(1000).optional(),
  aiMonthlyLimitUsd: z.number().min(0).max(10000).optional(),
  trendCollectIntervalMinutes: z.number().int().min(15).max(10080).optional(),
});

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const spending = getSpendingStatus();
    const usageRecords = repo.adminGetUsageSummary();
    const settings = repo.adminGetSettingsMap();
    return NextResponse.json({
      aiProvider: detectConfiguredProvider(),
      spending,
      settings,
      usageRecords,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const body = UpdateLimitsSchema.parse(await req.json());
    if (body.aiDailyLimitUsd !== undefined) {
      repo.adminSetSetting("ai_daily_limit_usd", String(body.aiDailyLimitUsd));
    }
    if (body.aiMonthlyLimitUsd !== undefined) {
      repo.adminSetSetting("ai_monthly_limit_usd", String(body.aiMonthlyLimitUsd));
    }
    if (body.trendCollectIntervalMinutes !== undefined) {
      repo.adminSetSetting(
        "trend_collect_interval_minutes",
        String(body.trendCollectIntervalMinutes)
      );
    }
    return NextResponse.json({
      ok: true,
      spending: getSpendingStatus(),
      settings: repo.adminGetSettingsMap(),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
