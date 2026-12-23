import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, sources } from "@/db/schema";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { runTrendCollection } from "@/trends/collector";

export async function GET() {
  try {
    const auth = await getSessionAuth();
    ScopedRepository.forUser(auth);
    const db = getDb();
    const lastRun = db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, "last_global_collect_at"))
      .get();
    const interval = db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, "trend_collect_interval_minutes"))
      .get();
    const sourceList = db.select().from(sources).all();
    return NextResponse.json({
      lastGlobalCollectAt: Number(lastRun?.value ?? 0),
      intervalMinutes: Number(interval?.value ?? 180),
      sources: sourceList,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);

    const rl = checkRateLimit(`admin-collect:${repo.userId}`, 6, 300_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `تم تفعيل حماية التكلفة والمعدل. انتظر ${rl.retryAfterSec} ثانية.` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const sourceIds = Array.isArray(body.sourceIds) ? (body.sourceIds as string[]) : undefined;
    const maxCostUsd = typeof body.maxCostUsd === "number" ? body.maxCostUsd : 0.25;

    const summary = await runTrendCollection({
      sourceIds,
      force: true,
      maxCostUsd,
    });
    repo.adminLogAction("manual_trend_collect", "collector", undefined, summary);
    return NextResponse.json({ summary });
  } catch (err) {
    return handleApiError(err);
  }
}
