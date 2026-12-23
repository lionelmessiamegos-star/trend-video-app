import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { checkOfficialKnowledgeSources } from "@/knowledge/checker";
import { checkRateLimit } from "@/lib/rate-limit";

const CreateKnowledgeSchema = z.object({
  platform: z.enum([
    "tiktok",
    "instagram_reels",
    "youtube_shorts",
    "facebook_reels",
    "all",
  ]),
  statement: z.string().min(10).max(1000),
  source: z.string().min(3).max(300),
  sourceUrl: z.string().url().optional().nullable().or(z.literal("")),
  sourceType: z.enum(["official", "reputable_analysis", "community_observation"]),
  dateVerified: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  confidence: z.enum(["high", "medium", "low"]),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const entries = repo.adminListKnowledgeEntries();
    return NextResponse.json({ entries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const raw = await req.json();

    if (raw?.action === "check_updates") {
      const rl = checkRateLimit(`kb-check:${repo.userId}`, 4, 300_000);
      if (!rl.allowed) {
        return NextResponse.json(
          { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل فحص جديد.` },
          { status: 429 }
        );
      }
      const report = await checkOfficialKnowledgeSources();
      repo.adminLogAction("knowledge_check_run", "knowledge_checker", undefined, report);
      return NextResponse.json({ report });
    }

    const body = CreateKnowledgeSchema.parse(raw);
    const created = repo.adminCreateKnowledgeEntry({
      ...body,
      sourceUrl: body.sourceUrl || null,
    });
    return NextResponse.json({ entry: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
