import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { resolveGeminiKey, startGeminiUpload } from "@/ai/video-analysis";

export const maxDuration = 60;

const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
const ALLOWED_MIME = /^(video\/(mp4|quicktime|webm|x-matroska|mpeg|3gpp)|audio\/(mpeg|mp4|wav|x-wav|ogg))$/;

function publicRow(row: ReturnType<ScopedRepository["getVideoAnalysis"]>) {
  const { geminiUploadUrl: _u, geminiFileName: _n, geminiFileUri: _f, ...rest } = row;
  return { ...rest, analysis: row.analysisJson ? JSON.parse(row.analysisJson) : null };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const profileId = new URL(req.url).searchParams.get("profileId") || undefined;
    return NextResponse.json({ analyses: repo.listVideoAnalyses(profileId).map(publicRow) });
  } catch (err) {
    return handleApiError(err);
  }
}

/** Start a chunked upload: creates the row + Gemini resumable session. */
export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = z
      .object({
        profileId: z.string().min(1),
        profileSnapshot: z.unknown().optional(),
        fileName: z.string().min(1).max(200),
        mimeType: z.string().min(1),
        sizeBytes: z.number().int().positive().max(MAX_VIDEO_BYTES),
      })
      .parse(await req.json());
    if (!ALLOWED_MIME.test(body.mimeType)) {
      return NextResponse.json(
        { error: "نوع الملف غير مدعوم. ارفع فيديو MP4 أو MOV أو WebM." },
        { status: 400 }
      );
    }
    const { apiKey } = resolveGeminiKey(repo.getUserGeminiConfig());
    const row = repo.createVideoAnalysis(body);
    try {
      const uploadUrl = await startGeminiUpload({
        apiKey,
        fileName: body.fileName,
        mimeType: body.mimeType,
        sizeBytes: body.sizeBytes,
      });
      repo.updateVideoAnalysis(row.id, { geminiUploadUrl: uploadUrl });
    } catch (err) {
      repo.updateVideoAnalysis(row.id, {
        status: "failed",
        errorMessage: err instanceof Error ? err.message : "تعذر بدء الرفع",
      });
      throw err;
    }
    return NextResponse.json({ id: row.id, chunkSize: 3 * 1024 * 1024 });
  } catch (err) {
    return handleApiError(err);
  }
}
