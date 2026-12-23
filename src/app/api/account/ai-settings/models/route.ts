import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { CURATED_GEMINI_MODELS, fetchLiveGeminiModels } from "@/ai/gemini-models";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

const FetchModelsSchema = z.object({
  geminiApiKey: z.string().trim().max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);

    const rl = checkRateLimit(`gemini-models:${repo.userId}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `طلبات كثيرة لجلب الموديلات. انتظر ${rl.retryAfterSec} ثانية.` },
        { status: 429, headers: NO_STORE_HEADERS }
      );
    }

    let bodyKey = "";
    try {
      const body = await req.json();
      const parsed = FetchModelsSchema.parse(body);
      bodyKey = parsed.geminiApiKey ?? "";
    } catch (err) {
      if (err instanceof z.ZodError) return handleApiError(err);
      // Empty body is allowed: fall back to saved key
    }

    const savedConfig = repo.getUserGeminiConfig();
    const apiKeyToUse = bodyKey || savedConfig?.apiKey || "";

    if (!apiKeyToUse) {
      return NextResponse.json(
        {
          models: CURATED_GEMINI_MODELS,
          source: "curated",
          keyValid: false,
          message: "أدخل مفتاح Gemini API أولاً لفحصه وجلب أحدث الموديلات المتاحة لحسابك.",
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    const result = await fetchLiveGeminiModels(apiKeyToUse);
    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err);
  }
}
