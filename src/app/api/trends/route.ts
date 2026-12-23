import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { trends } from "@/db/schema";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { triggerBackgroundCollectionIfStale } from "@/jobs/scheduler";

export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    ScopedRepository.forUser(auth);
    triggerBackgroundCollectionIfStale();
    const db = getDb();
    const url = new URL(req.url);
    const stage = url.searchParams.get("stage");
    const type = url.searchParams.get("type");
    const platform = url.searchParams.get("platform");
    const origin = url.searchParams.get("origin");
    const q = (url.searchParams.get("q") || "").trim().toLowerCase();

    const rows = db
      .select()
      .from(trends)
      .where(eq(trends.isBlocked, 0))
      .orderBy(desc(trends.score), desc(trends.lastSeenAt))
      .limit(150)
      .all();

    const filtered = rows.filter((t) => {
      if (stage && t.stage !== stage) return false;
      if (type && t.type !== type) return false;
      if (origin && t.dataOrigin !== origin) return false;
      if (platform) {
        const plats: string[] = JSON.parse(t.platformsJson || "[]");
        if (!plats.includes(platform)) return false;
      }
      if (q) {
        const hay = `${t.title} ${t.description} ${t.nichesJson}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return NextResponse.json({ trends: filtered });
  } catch (err) {
    return handleApiError(err);
  }
}
