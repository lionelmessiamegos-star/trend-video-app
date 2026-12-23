import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { checkRateLimit } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";
import { ingestNormalizedSignal } from "@/trends/collector";
import { sanitizeUntrustedText } from "@/trends/safety";

const SubmitLinkSchema = z.object({
  url: z.string().url("من فضلك أدخل رابطاً صحيحاً"),
  note: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);

    const rl = checkRateLimit(`submit-link:${repo.userId}`, 15, 300_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `طلبات كثيرة. انتظر ${rl.retryAfterSec} ثانية.` },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { url, note } = SubmitLinkSchema.parse(body);

    const parsedUrl = new URL(url);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      return NextResponse.json({ error: "يُسمح فقط بروابط http/https" }, { status: 400 });
    }
    const host = parsedUrl.hostname.toLowerCase();
    const isHost = (domain: string) => host === domain || host.endsWith(`.${domain}`);
    let title = "";
    let author = "";
    let platform = "tiktok";

    try {
      if (isHost("youtube.com") || isHost("youtu.be")) {
        platform = "youtube_shorts";
        const res = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(parsedUrl.toString())}&format=json`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (res.ok) {
          const json = await res.json();
          title = sanitizeUntrustedText(json.title || "", 160);
          author = sanitizeUntrustedText(json.author_name || "", 80);
        }
      } else if (isHost("tiktok.com")) {
        platform = "tiktok";
        const res = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsedUrl.toString())}`,
          { signal: AbortSignal.timeout(5000) }
        );
        if (res.ok) {
          const json = await res.json();
          title = sanitizeUntrustedText(json.title || "", 160);
          author = sanitizeUntrustedText(json.author_name || "", 80);
        }
      } else if (isHost("instagram.com")) {
        platform = "instagram_reels";
      } else if (isHost("facebook.com") || isHost("fb.watch")) {
        platform = "facebook_reels";
      }
    } catch {
      // Legal fallback: store user note without scraping protected endpoints
    }

    const finalTitle =
      title ||
      sanitizeUntrustedText(note || "", 140) ||
      `رابط مشارك من For You (${host})`;

    const ingested = ingestNormalizedSignal(
      "user_pasted_link",
      "رابط من صفحة For You للمستخدم",
      0.75,
      {
        type: "format",
        title: finalTitle,
        description: note
          ? `${sanitizeUntrustedText(note, 220)}${author ? ` (الحساب: ${author})` : ""}`
          : `إشارة مرصودة من رابط شاركه صانع محتوى${author ? ` (${author})` : ""}.`,
        examples: [finalTitle],
        platforms: [platform],
        country: "EG",
        language: /[\u0600-\u06FF]/.test(finalTitle) ? "ar" : "en",
        niches: ["مشاركة مستخدم"],
        url,
        metricValue: null,
        metricLabel: "مشارك من For You",
        creatorCount: 1,
        observedAt: Date.now(),
        dataOrigin: "real",
      }
    );

    return NextResponse.json({ ok: true, ...ingested, title: finalTitle });
  } catch (err) {
    return handleApiError(err);
  }
}
