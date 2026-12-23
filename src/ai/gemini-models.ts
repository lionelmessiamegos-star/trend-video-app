export interface GeminiModelOption {
  id: string;
  displayName: string;
  description: string;
  badge?: string;
  category: "latest" | "reasoning" | "balanced" | "lite" | "legacy";
  source: "curated" | "live";
}

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

// Curated list of latest Google Gemini text/multimodal models (2026-12)
export const CURATED_GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: "gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    description: "الأحدث والأسرع للمهام الذكية وكتابة أفكار الفيديو",
    badge: "حديث",
    category: "latest",
    source: "curated",
  },
  {
    id: "gemini-3.1-pro-preview",
    displayName: "Gemini 3.1 Pro Preview",
    description: "الأقوى للتحليل العميق وصياغة السكريبت الاحترافي (معاينة)",
    badge: "الأقوى",
    category: "reasoning",
    source: "curated",
  },
  {
    id: "gemini-3.5-flash",
    displayName: "Gemini 3.5 Flash",
    description: "سريع ومتوازن لتوليد الأفكار اليومية",
    badge: "الجيل 3.5",
    category: "balanced",
    source: "curated",
  },
  {
    id: "gemini-3.1-flash-lite",
    displayName: "Gemini 3.1 Flash-Lite",
    description: "اقتصادي جداً وسريع للاستخدام الكثيف",
    badge: "اقتصادي",
    category: "lite",
    source: "curated",
  },
  {
    id: "gemini-2.5-pro",
    displayName: "Gemini 2.5 Pro",
    description: "إصدار مستقر وقوي للتحليل والتفكير المنطقي",
    category: "legacy",
    source: "curated",
  },
  {
    id: "gemini-2.5-flash",
    displayName: "Gemini 2.5 Flash",
    description: "إصدار مستقر ومتوازن بين السرعة والتكلفة — الافتراضي الأكثر ثباتاً لنتائج JSON",
    badge: "موصى به • مستقر",
    category: "balanced",
    source: "curated",
  },
  {
    id: "gemini-2.5-flash-lite",
    displayName: "Gemini 2.5 Flash-Lite",
    description: "إصدار خفيف ومنخفض التكلفة من الجيل 2.5",
    category: "legacy",
    source: "curated",
  },
];

export const GEMINI_MODEL_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,99}$/;

interface GoogleModelRaw {
  name?: string;
  displayName?: string;
  description?: string;
  supportedGenerationMethods?: string[];
}

const EXCLUDED_MODEL_SUBSTRINGS = [
  "embedding",
  "imagen",
  "veo",
  "aqa",
  "tts",
  "audio",
  "live",
  "robotics",
  "computer-use",
  "image-generation",
  "-image",
  "bison",
  "gecko",
];

function scoreModelPriority(id: string): number {
  const lower = id.toLowerCase();
  if (lower === DEFAULT_GEMINI_MODEL) return 1000;
  if (lower === "gemini-3.1-pro-preview") return 980;

  let score = 0;
  // Prioritize newer major/minor versions
  const versionMatch = lower.match(/^gemini-(\d+)(?:\.(\d+))?/);
  if (versionMatch) {
    const major = Number(versionMatch[1]);
    const minor = Number(versionMatch[2] ?? 0);
    score += major * 100 + minor * 10;
  }

  if (lower.includes("-flash") && !lower.includes("lite")) score += 5;
  if (lower.includes("-pro")) score += 4;
  if (lower.includes("lite")) score += 2;
  if (lower.includes("preview") || lower.includes("exp")) score -= 1;
  if (lower.includes("latest")) score += 6;
  return score;
}

function classifyModel(id: string): {
  category: GeminiModelOption["category"];
  badge?: string;
} {
  const lower = id.toLowerCase();
  if (lower === DEFAULT_GEMINI_MODEL) {
    return { category: "balanced", badge: "موصى به • مستقر" };
  }
  if (lower.includes("lite")) {
    return { category: "lite", badge: "اقتصادي" };
  }
  if (lower.includes("-pro")) {
    return { category: "reasoning", badge: lower.includes("preview") ? "الأقوى • معاينة" : "قوي" };
  }
  if (lower.startsWith("gemini-3") || lower.startsWith("gemini-4")) {
    return { category: "latest", badge: "حديث" };
  }
  return { category: "balanced" };
}

export interface FetchGeminiModelsResult {
  models: GeminiModelOption[];
  source: "live" | "curated";
  keyValid: boolean;
  message?: string;
}

export async function fetchLiveGeminiModels(apiKey: string): Promise<FetchGeminiModelsResult> {
  const trimmed = apiKey.trim();
  if (!trimmed) {
    return {
      models: CURATED_GEMINI_MODELS,
      source: "curated",
      keyValid: false,
      message: "من فضلك أدخل مفتاح Gemini API أولاً لجلب القائمة المباشرة من Google.",
    };
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
      trimmed
    )}&pageSize=100`;
    const res = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });

    if (!res.ok) {
      let friendly = `تعذر التحقق من المفتاح (رمز الخطأ ${res.status}).`;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        friendly =
          "مفتاح Gemini API غير صحيح أو غير مصرح له. تأكد من نسخه بالكامل من Google AI Studio.";
      } else if (res.status === 429) {
        friendly = "تم تجاوز حد الطلبات مؤقتاً لدى Google. حاول مرة أخرى بعد قليل.";
      }
      return {
        models: CURATED_GEMINI_MODELS,
        source: "curated",
        keyValid: false,
        message: friendly,
      };
    }

    const json = (await res.json()) as { models?: GoogleModelRaw[] };
    const rawModels = Array.isArray(json.models) ? json.models : [];
    const curatedMap = new Map(CURATED_GEMINI_MODELS.map((m) => [m.id, m]));

    const filtered: GeminiModelOption[] = [];
    const seen = new Set<string>();

    for (const raw of rawModels) {
      const fullName = raw.name ?? "";
      const id = fullName.replace(/^models\//, "").trim();
      if (!id || seen.has(id)) continue;
      const lower = id.toLowerCase();
      if (!lower.startsWith("gemini-")) continue;
      const methods = raw.supportedGenerationMethods ?? [];
      if (!methods.includes("generateContent")) continue;
      if (EXCLUDED_MODEL_SUBSTRINGS.some((sub) => lower.includes(sub))) continue;
      if (!GEMINI_MODEL_ID_REGEX.test(id)) continue;

      seen.add(id);
      const curated = curatedMap.get(id);
      const classified = classifyModel(id);
      filtered.push({
        id,
        displayName: curated?.displayName ?? raw.displayName?.trim() ?? id,
        description:
          curated?.description ??
          (raw.description?.trim().slice(0, 110) || "موديل متاح عبر حسابك في Gemini API"),
        badge: curated?.badge ?? classified.badge,
        category: curated?.category ?? classified.category,
        source: "live",
      });
    }

    if (filtered.length === 0) {
      return {
        models: CURATED_GEMINI_MODELS,
        source: "curated",
        keyValid: true,
        message: "المفتاح صالح، لكن لم ترجع قائمة موديلات نصية؛ تم عرض القائمة المحدثة الافتراضية.",
      };
    }

    filtered.sort((a, b) => scoreModelPriority(b.id) - scoreModelPriority(a.id));

    return {
      models: filtered,
      source: "live",
      keyValid: true,
      message: `المفتاح صالح! تم جلب ${filtered.length} موديلاً متاحاً من Google Gemini API.`,
    };
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === "TimeoutError";
    return {
      models: CURATED_GEMINI_MODELS,
      source: "curated",
      keyValid: false,
      message: isTimeout
        ? "انتهت مهلة الاتصال بخدمة Google Gemini. تم الاحتفاظ بالقائمة المحدثة الافتراضية."
        : "تعذر الاتصال بخدمة Google Gemini حالياً. تحقق من الإنترنت أو جرّب لاحقاً.",
    };
  }
}

export function formatGeminiApiErrorArabic(status: number, bodyText: string): string {
  const lower = bodyText.toLowerCase();
  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid")
  ) {
    return "مفتاح Gemini API غير صالح أو منتهي الصلاحية. راجعه في صفحة الإعدادات.";
  }
  if (status === 404 || lower.includes("not found")) {
    return "اسم موديل Gemini المختار غير متاح لهذا المفتاح. افتح الإعدادات واختر موديلاً من القائمة المحدثة.";
  }
  if (status === 429 || lower.includes("quota") || lower.includes("rate limit")) {
    return "تم الوصول للحد المجاني/الاستهلاك لمفتاح Gemini API الخاص بك. جرّب موديل Flash الاقتصادي أو انتظر قليلاً.";
  }
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return `خدمة Gemini مشغولة مؤقتاً دلوقتي (${status}). دي مش مشكلة في مفتاحك؛ جرّب تاني بعد شوية.`;
  }
  return `خطأ من Gemini API (${status}). تحقق من المفتاح والموديل في الإعدادات.`;
}
