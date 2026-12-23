import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { computeResultsInsights } from "@/lib/insights";

const ResultSchema = z.object({
  ideaId: z.string().min(1),
  platform: z.enum(["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"]),
  views: z.number().int().min(0),
  avgWatchTimeSec: z.number().min(0).optional(),
  completionRate: z.number().min(0).max(100).optional(),
  likes: z.number().int().min(0).optional(),
  shares: z.number().int().min(0).optional(),
  saves: z.number().int().min(0).optional(),
  comments: z.number().int().min(0).optional(),
  follows: z.number().int().min(0).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const profileId = new URL(req.url).searchParams.get("profileId") || undefined;
    const rows = repo.listResults(profileId);
    const insights = computeResultsInsights(rows);
    return NextResponse.json({ results: rows, insights });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = await req.json();
    const data = ResultSchema.parse(body);
    const row = repo.recordResult(data);
    return NextResponse.json({ result: row }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
