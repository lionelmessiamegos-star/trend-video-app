import { NextRequest, NextResponse } from "next/server";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { forwardGeminiChunk } from "@/ai/video-analysis";

export const maxDuration = 120;
const MAX_CHUNK_BYTES = 4 * 1024 * 1024; // under Vercel's request-body cap

/** Receive one <=3MB chunk and forward it into the Gemini upload session. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const { id } = await params;
    const row = repo.getVideoAnalysis(id);
    if (row.status !== "uploading" || !row.geminiUploadUrl) {
      return NextResponse.json({ error: "جلسة الرفع دي مش شغالة. ارفع الفيديو من جديد." }, { status: 409 });
    }
    const offset = Number(new URL(req.url).searchParams.get("offset"));
    if (!Number.isInteger(offset) || offset !== row.uploadedBytes) {
      return NextResponse.json(
        { error: "ترتيب أجزاء الملف اتلخبط. ارفع الفيديو من جديد.", expectedOffset: row.uploadedBytes },
        { status: 409 }
      );
    }
    const chunk = Buffer.from(await req.arrayBuffer());
    if (chunk.length === 0 || chunk.length > MAX_CHUNK_BYTES) {
      return NextResponse.json({ error: "حجم جزء الملف غير صالح." }, { status: 400 });
    }
    const newOffset = offset + chunk.length;
    if (newOffset > row.sizeBytes) {
      return NextResponse.json({ error: "الملف أكبر من الحجم المعلن." }, { status: 400 });
    }
    const finalize = newOffset === row.sizeBytes;
    const file = await forwardGeminiChunk({
      uploadUrl: row.geminiUploadUrl,
      offset,
      chunk,
      finalize,
    });
    repo.updateVideoAnalysis(id, {
      uploadedBytes: newOffset,
      ...(finalize && file
        ? {
            status: "uploaded" as const,
            geminiFileName: file.name,
            geminiFileUri: file.uri,
            geminiUploadUrl: null,
          }
        : {}),
    });
    return NextResponse.json({ uploadedBytes: newOffset, done: finalize });
  } catch (err) {
    return handleApiError(err);
  }
}
