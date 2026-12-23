import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { recordAIUsage } from "@/ai/cost";
import { PROMPT_VERSION } from "@/ai/prompts/v1";
import {
  analyzeGeminiVideo,
  deleteGeminiFile,
  forwardGeminiChunk,
  resolveGeminiKey,
  startGeminiUpload,
  waitGeminiFileActive,
} from "@/ai/video-analysis";
import {
  assertPublicHttpsUrl,
  extractOgVideoUrl,
  mediaMimeFromUrl,
  youtubeVideoId,
} from "@/lib/video-url";

export const maxDuration = 300;

const MAX_BYTES = 100 * 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; TrendVideoApp/1.0)";

/** Fetch following redirects manually so every hop passes the SSRF check. */
async function fetchPublic(rawUrl: string, timeoutMs = 60_000): Promise<Response> {
  let current = rawUrl;
  for (let hop = 0; hop <= 5; hop++) {
    const url = await assertPublicHttpsUrl(current);
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "User-Agent": UA, Accept: "video/*,audio/*,text/html;q=0.8" },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("الرابط بيحوّل لمكان مش معروف.");
      current = new URL(loc, url).toString();
      continue;
    }
    return res;
  }
  throw new Error("الرابط بيحوّل كتير. جرّب الرابط المباشر للفيديو.");
}

async function readCapped(res: Response, cap: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > cap) throw new Error("الفيديو أكبر من 100 ميجا. ارفعه كملف أو اختار نسخة أصغر.");
  if (!res.body) throw new Error("مش قادرين نقرأ الفيديو من الرابط.");
  const chunks: Buffer[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) {
      await reader.cancel().catch(() => {});
      throw new Error("الفيديو أكبر من 100 ميجا. ارفعه كملف أو اختار نسخة أصغر.");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

/**
 * Analyze a video from a pasted link (not just an upload):
 * - YouTube links go to Gemini as a YouTube URL (it watches + listens).
 * - Direct media links / pages exposing og:video are fetched server-side
 *   (SSRF-checked, size-capped) and forwarded to the Gemini File API.
 * - Anything else fails honestly and asks for an upload instead.
 */
export async function POST(req: NextRequest) {
  const started = Date.now();
  let repo: ScopedRepository | null = null;
  let rowId: string | null = null;
  let geminiFileName: string | null = null;
  let apiKey = "";
  try {
    const auth = await getSessionAuth();
    repo = ScopedRepository.forUser(auth);
    const body = z
      .object({
        profileId: z.string().min(1),
        profileSnapshot: z.unknown().optional(),
        url: z.string().min(8).max(2048),
      })
      .parse(await req.json());
    const key = resolveGeminiKey(repo.getUserGeminiConfig());
    apiKey = key.apiKey;

    const ytId = youtubeVideoId(body.url);
    if (ytId) {
      const row = repo.createVideoAnalysis({
        profileId: body.profileId,
        profileSnapshot: body.profileSnapshot,
        fileName: `youtube:${ytId}`,
        mimeType: "video/mp4",
        sizeBytes: 0,
      });
      rowId = row.id;
      repo.updateVideoAnalysis(row.id, { status: "analyzing" });
      const result = await analyzeGeminiVideo({
        apiKey,
        model: key.model,
        fileUri: `https://www.youtube.com/watch?v=${ytId}`,
        mimeType: "video/mp4",
      });
      repo.updateVideoAnalysis(row.id, {
        status: "completed",
        analysisJson: JSON.stringify(result.analysis),
        modelName: result.model,
      });
      recordAIUsage({
        userId: repo.userId, profileId: row.profileId, operation: "video_audio_analysis_url",
        provider: "gemini", model: result.model, tier: "strong", promptVersion: PROMPT_VERSION,
        inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: Date.now() - started, success: true,
      });
      return NextResponse.json({ id: row.id, source: "youtube", analysis: result.analysis, modelName: result.model });
    }

    // Non-YouTube: resolve to a direct media file.
    let mediaUrl = body.url;
    let res = await fetchPublic(mediaUrl);
    if (!res.ok) throw new Error(`الرابط رجّع خطأ (${res.status}). اتأكد إن الفيديو عام.`);
    let mime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!/^(video|audio)\//.test(mime)) {
      // Probably a watch page: look for og:video inside it.
      const html = (await readCapped(res, 2 * 1024 * 1024)).toString("utf8");
      const og = extractOgVideoUrl(html, mediaUrl);
      if (!og) {
        throw new Error(
          "مش قادرين نوصل لملف الفيديو من الرابط ده (المنصة قافلاه). نزّل الفيديو وارفعه من «حلّل فيديو»، أو الصق رابط YouTube."
        );
      }
      mediaUrl = og;
      res = await fetchPublic(mediaUrl);
      if (!res.ok) throw new Error(`رابط الفيديو المباشر رجّع خطأ (${res.status}).`);
      mime = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    }
    if (!/^(video|audio)\//.test(mime)) mime = mediaMimeFromUrl(mediaUrl) ?? "";
    if (!/^(video|audio)\//.test(mime)) {
      throw new Error("الرابط ده مش ملف فيديو مباشر. ارفع الفيديو كملف بدل الرابط.");
    }
    const data = await readCapped(res, MAX_BYTES);
    if (data.length === 0) throw new Error("ملف الفيديو فاضي.");

    const host = new URL(body.url).hostname;
    const row = repo.createVideoAnalysis({
      profileId: body.profileId,
      profileSnapshot: body.profileSnapshot,
      fileName: `link:${host}`,
      mimeType: mime,
      sizeBytes: data.length,
    });
    rowId = row.id;
    const uploadUrl = await startGeminiUpload({
      apiKey, fileName: row.fileName, mimeType: mime, sizeBytes: data.length,
    });
    repo.updateVideoAnalysis(row.id, { geminiUploadUrl: uploadUrl });
    const CHUNK = 8 * 1024 * 1024;
    let file = null;
    for (let offset = 0; offset < data.length; offset += CHUNK) {
      const chunk = data.subarray(offset, Math.min(offset + CHUNK, data.length));
      file = await forwardGeminiChunk({
        uploadUrl, offset, chunk, finalize: offset + chunk.length === data.length,
      });
    }
    if (!file) throw new Error("رفع الفيديو لـ Gemini ما اكتملش. جرّب تاني.");
    geminiFileName = file.name;
    repo.updateVideoAnalysis(row.id, {
      status: "analyzing", uploadedBytes: data.length,
      geminiFileName: file.name, geminiFileUri: file.uri, geminiUploadUrl: null,
    });
    await waitGeminiFileActive({ apiKey, fileName: file.name });
    const result = await analyzeGeminiVideo({ apiKey, model: key.model, fileUri: file.uri, mimeType: mime });
    repo.updateVideoAnalysis(row.id, {
      status: "completed", analysisJson: JSON.stringify(result.analysis),
      modelName: result.model, geminiFileName: null, geminiFileUri: null,
    });
    recordAIUsage({
      userId: repo.userId, profileId: row.profileId, operation: "video_audio_analysis_url",
      provider: "gemini", model: result.model, tier: "strong", promptVersion: PROMPT_VERSION,
      inputTokens: 0, outputTokens: 0, costUsd: 0, latencyMs: Date.now() - started, success: true,
    });
    return NextResponse.json({ id: row.id, source: "link", analysis: result.analysis, modelName: result.model });
  } catch (err) {
    if (repo && rowId) {
      try {
        repo.updateVideoAnalysis(rowId, {
          status: "failed",
          errorMessage: err instanceof Error ? err.message : "تعذر تحليل الفيديو من الرابط",
        });
      } catch { /* row may belong to a vanished container */ }
    }
    return handleApiError(err);
  } finally {
    if (apiKey && geminiFileName) await deleteGeminiFile({ apiKey, fileName: geminiFileName });
  }
}
