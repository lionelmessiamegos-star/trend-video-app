import { NextRequest, NextResponse } from "next/server";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { recordAIUsage } from "@/ai/cost";
import { PROMPT_VERSION } from "@/ai/prompts/v1";
import {
  analyzeGeminiVideo,
  deleteGeminiFile,
  resolveGeminiKey,
  waitGeminiFileActive,
} from "@/ai/video-analysis";

export const maxDuration = 300;

/** Gemini watches + listens, we save the analysis, then delete its file. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await getSessionAuth();
  const repo = ScopedRepository.forUser(auth);
  const { id } = await params;
  const row = repo.getVideoAnalysis(id);
  if (row.status === "completed" && row.analysisJson) {
    return NextResponse.json({ analysis: JSON.parse(row.analysisJson), modelName: row.modelName });
  }
  if (!row.geminiFileName || !row.geminiFileUri) {
    return NextResponse.json({ error: "رفع الفيديو لسه ما اكتملش." }, { status: 409 });
  }
  const started = Date.now();
  try {
    const { apiKey, model } = resolveGeminiKey(repo.getUserGeminiConfig());
    repo.updateVideoAnalysis(id, { status: "analyzing", errorMessage: null });
    await waitGeminiFileActive({ apiKey, fileName: row.geminiFileName });
    const result = await analyzeGeminiVideo({
      apiKey,
      model,
      fileUri: row.geminiFileUri,
      mimeType: row.mimeType,
    });
    repo.updateVideoAnalysis(id, {
      status: "completed",
      analysisJson: JSON.stringify(result.analysis),
      modelName: result.model,
      geminiFileName: null,
      geminiFileUri: null,
    });
    recordAIUsage({
      userId: repo.userId,
      profileId: row.profileId,
      operation: "video_audio_analysis",
      provider: "gemini",
      model: result.model,
      tier: "strong",
      promptVersion: PROMPT_VERSION,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: Date.now() - started,
      success: true,
    });
    return NextResponse.json({ analysis: result.analysis, modelName: result.model });
  } catch (err) {
    repo.updateVideoAnalysis(id, {
      status: "failed",
      errorMessage: err instanceof Error ? err.message : "تعذر تحليل الفيديو",
    });
    return handleApiError(err);
  } finally {
    // Delete the uploaded file from Gemini either way (best effort).
    try {
      const { apiKey } = resolveGeminiKey(repo.getUserGeminiConfig());
      await deleteGeminiFile({ apiKey, fileName: row.geminiFileName });
    } catch {
      // No key / already deleted: nothing to clean.
    }
  }
}
