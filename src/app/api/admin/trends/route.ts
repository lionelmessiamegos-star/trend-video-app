import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const CreateManualTrendSchema = z.object({
  type: z.enum(["topic", "meme", "sound", "format", "hashtag", "challenge", "event"]),
  title: z.string().min(3).max(200),
  description: z.string().min(5).max(1500),
  examples: z.array(z.string().max(250)).max(6).optional(),
  platforms: z
    .array(z.enum(["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"]))
    .min(1),
  country: z.string().min(2).max(5).optional(),
  language: z.enum(["ar", "en", "mixed"]).optional(),
  niches: z.array(z.string().max(60)).max(10).optional(),
  sourceUrl: z.string().url().optional().nullable().or(z.literal("")),
  requiresHumanReview: z.boolean().optional(),
  memeDetails: z
    .object({
      whereUsed: z.string().max(300),
      tone: z.string().max(300),
      jokeStructure: z.string().max(400),
      suitableUse: z.string().max(400),
      badUse: z.string().max(400),
      verificationStatus: z.enum(["verified", "unverified"]),
    })
    .optional()
    .nullable(),
});

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const list = repo.adminListTrends(200);
    return NextResponse.json({ trends: list });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const body = CreateManualTrendSchema.parse(await req.json());
    const created = repo.adminCreateManualTrend({
      ...body,
      sourceUrl: body.sourceUrl || null,
      memeDetails: body.memeDetails ?? null,
    });
    return NextResponse.json({ trend: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
