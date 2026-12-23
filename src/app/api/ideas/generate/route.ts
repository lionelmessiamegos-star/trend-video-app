import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth, refreshSessionProfile } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";
import { runIdeaPipeline } from "@/ai/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const GenerateSchema = z.object({
  profileId: z.string().min(1),
  mode: z.enum(["suggest", "improve", "ride_trend", "pasted_link", "content_week"]).default("suggest"),
  targetCount: z.number().int().min(1).max(7).optional(),
  trendId: z.string().optional(),
  userIdeaText: z.string().max(1500).optional(),
  pastedUrl: z.string().url().optional(),
  // Client-cached profile, used only to self-heal ephemeral containers.
  profileSnapshot: z.unknown().optional(),
});

async function fetchOembedForUrl(url: string): Promise<{
  url: string;
  title?: string;
  authorName?: string;
  platform?: string;
}> {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host.includes("youtube.com") || host.includes("youtu.be")) {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const json = await res.json();
        return {
          url,
          title: json.title,
          authorName: json.author_name,
          platform: "youtube_shorts",
        };
      }
    }
    if (host.includes("tiktok.com")) {
      const res = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const json = await res.json();
        return {
          url,
          title: json.title,
          authorName: json.author_name,
          platform: "tiktok",
        };
      }
    }
  } catch {
    // Graceful fallback if oEmbed unavailable
  }
  return { url, title: "فيديو من رابط خارجي (بيانات عامة محدودة)" };
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);

    const rl = checkRateLimit(`generate:${repo.userId}`, 12, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `وصلت للحد المؤقت لتوليد الأفكار. انتظر ${rl.retryAfterSec} ثانية.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = GenerateSchema.parse(body);
    const { profileSnapshot, ...jobInput } = parsed;
    const job = repo.createJob(parsed.profileId, parsed.mode, jobInput, profileSnapshot);
    // Carry the profile in the signed cookie from now on, so the next
    // fresh container restores it without needing the client cache.
    await refreshSessionProfile(auth!, repo.getProfile(parsed.profileId));

    try {
      const pastedLinkMeta =
        parsed.mode === "pasted_link" && parsed.pastedUrl
          ? await fetchOembedForUrl(parsed.pastedUrl)
          : undefined;

      const result = await runIdeaPipeline({
        repo,
        profileId: parsed.profileId,
        mode: parsed.mode,
        targetCount: parsed.targetCount,
        trendId: parsed.trendId,
        userIdeaText: parsed.userIdeaText,
        pastedLinkMeta,
        jobId: job.id,
      });

      return NextResponse.json({
        jobId: job.id,
        ideas: result.ideas,
        dataOrigin: result.dataOrigin,
        providerName: result.providerName,
        providerSource: result.providerSource,
        modelName: result.modelName,
        honestNote: result.honestNote,
        staleDataWarning: result.staleDataWarning,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "فشل التوليد";
      repo.updateJobProgress(job.id, {
        status: "failed",
        errorMessage: msg,
        currentStep: "تعذر إكمال التوليد",
      });
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
