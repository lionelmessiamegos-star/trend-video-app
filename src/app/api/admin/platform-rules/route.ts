import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const UpdateRuleSchema = z.object({
  platform: z.enum(["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"]),
  suggestedLengthSec: z.string().min(2).max(120).optional(),
  maxHashtags: z.number().int().min(0).max(30).optional(),
  captionGuidance: z.string().min(5).max(800).optional(),
  soundGuidance: z.string().min(5).max(800).optional(),
  watermarkWarning: z.string().min(5).max(800).optional(),
  businessAudioWarning: z.string().min(5).max(800).optional(),
  coverTextGuidance: z.string().min(5).max(500).optional(),
  postingNotes: z.string().min(5).max(800).optional(),
  source: z.string().min(3).max(300).optional(),
  lastVerifiedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const rules = repo.adminListPlatformRules();
    return NextResponse.json({ rules });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const body = UpdateRuleSchema.parse(await req.json());
    const { platform, ...patch } = body;
    repo.adminUpdatePlatformRule(platform, patch);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
