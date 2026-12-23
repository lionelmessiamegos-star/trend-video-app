import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { trends } from "@/db/schema";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { aggregateTrendingSounds } from "@/ai/video-analysis";

/**
 * «أصوات رايجة»: only sounds actually observed — repeated across the
 * user's analyzed videos and/or collected sound trends. Never invented;
 * empty means we say so.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const profileId = new URL(req.url).searchParams.get("profileId") || undefined;
    const analyses = repo
      .listVideoAnalyses(profileId, 100)
      .filter((a) => a.status === "completed");
    const soundTrends = getDb()
      .select()
      .from(trends)
      .where(and(eq(trends.type, "sound"), eq(trends.isBlocked, 0)))
      .all();
    const sounds = aggregateTrendingSounds(analyses, soundTrends);
    return NextResponse.json({
      sounds,
      analyzedCount: analyses.length,
      honestNote:
        sounds.length === 0
          ? "لسه مفيش أصوات مرصودة. حلّل فيديوهات من «عندي فكرة» وهنرصد الأصوات المتكررة هنا — مش هنخترع أصوات."
          : null,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
