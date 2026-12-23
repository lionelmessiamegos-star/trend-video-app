import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth, refreshSessionAi } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";
import { detectConfiguredProvider } from "@/ai/providers/live";
import {
  CURATED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  GEMINI_MODEL_ID_REGEX,
} from "@/ai/gemini-models";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

const UpdateAiSettingsSchema = z.object({
  geminiApiKey: z
    .string()
    .trim()
    .max(300, "طول المفتاح غير صالح")
    .optional(),
  geminiModel: z
    .string()
    .trim()
    .regex(GEMINI_MODEL_ID_REGEX, "اسم الموديل غير صالح (استخدم حروفاً إنجليزية وأرقاماً وشرطة فقط)")
    .optional()
    .nullable(),
  clearKey: z.boolean().optional(),
});

function buildPublicPayload(repo: ScopedRepository) {
  const settings = repo.getUserAiSettingsPublic();
  const serverFallbackProvider = detectConfiguredProvider();
  const effectiveSource = settings.hasGeminiKey
    ? "user"
    : serverFallbackProvider !== "mock"
      ? "server"
      : "mock";

  return {
    settings: {
      ...settings,
      geminiModel: settings.geminiModel || DEFAULT_GEMINI_MODEL,
    },
    effectiveSource,
    serverFallbackProvider,
    defaultModel: DEFAULT_GEMINI_MODEL,
    models: CURATED_GEMINI_MODELS,
  };
}

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    return NextResponse.json(buildPublicPayload(repo), { headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = await req.json();
    const parsed = UpdateAiSettingsSchema.parse(body);

    if (parsed.geminiApiKey !== undefined && parsed.geminiApiKey.length > 0 && parsed.geminiApiKey.length < 16) {
      return NextResponse.json(
        { error: "مفتاح Gemini API يبدو قصيراً جداً. تأكد من نسخه بالكامل من Google AI Studio." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (parsed.geminiApiKey && /\s/.test(parsed.geminiApiKey)) {
      return NextResponse.json(
        { error: "مفتاح Gemini API لا يجب أن يحتوي على مسافات." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    repo.saveUserAiSettings({
      geminiApiKey: parsed.geminiApiKey || undefined,
      geminiModel: parsed.geminiModel === undefined ? undefined : parsed.geminiModel,
      clearKey: parsed.clearKey,
    });

    if (auth) await refreshSessionAi(auth, repo.getUserAiSettingsSnapshot());
    return NextResponse.json(
      { ok: true, ...buildPublicPayload(repo) },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    repo.deleteUserAiSettings();
    if (auth) await refreshSessionAi(auth, null);
    return NextResponse.json(
      { ok: true, ...buildPublicPayload(repo) },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
