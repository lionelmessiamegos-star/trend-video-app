import { DEFAULT_GEMINI_MODEL, formatGeminiApiErrorArabic } from "./gemini-models";
import { parseModelJson, ProviderCallError } from "./providers/live";
import { VideoAudioAnalysisSchema, type VideoAudioAnalysis } from "./types";

/**
 * Gemini File API video+audio understanding.
 *
 * The browser never sees the API key and never uploads the whole file in
 * one request (Vercel caps request bodies): it sends <=3MB chunks to our
 * server, which forwards each chunk into a Gemini resumable-upload
 * session. The session URL stays server-side in the DB.
 */

export interface GeminiKeyConfig {
  apiKey: string;
  model: string;
}

export function resolveGeminiKey(userConfig?: { apiKey?: string; model?: string | null } | null): GeminiKeyConfig {
  const apiKey = (userConfig?.apiKey || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new ProviderCallError(
      "تحليل الفيديو محتاج مفتاح Gemini. ضيف مفتاحك من الإعدادات الأول، وبعدين ارفع الفيديو تاني."
    );
  }
  return { apiKey, model: userConfig?.model?.trim() || DEFAULT_GEMINI_MODEL };
}

const BASE = "https://generativelanguage.googleapis.com";

async function geminiError(res: Response): Promise<ProviderCallError> {
  const body = await res.text().catch(() => "");
  return new ProviderCallError(formatGeminiApiErrorArabic(res.status, body), {
    status: res.status,
    retryable: [408, 429, 500, 502, 503, 504].includes(res.status),
  });
}

export async function startGeminiUpload(params: {
  apiKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}): Promise<string> {
  const res = await fetch(`${BASE}/upload/v1beta/files?key=${encodeURIComponent(params.apiKey)}`, {
    method: "POST",
    signal: AbortSignal.timeout(30_000),
    headers: {
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(params.sizeBytes),
      "X-Goog-Upload-Header-Content-Type": params.mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: params.fileName } }),
  });
  if (!res.ok) throw await geminiError(res);
  const uploadUrl = res.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new ProviderCallError("Gemini ما رجّعش رابط رفع. جرّب تاني.");
  return uploadUrl;
}

export interface GeminiFileHandle {
  name: string;
  uri: string;
  mimeType: string;
  state: string;
}

/** Forward one chunk; returns the file handle when finalize completes. */
export async function forwardGeminiChunk(params: {
  uploadUrl: string;
  offset: number;
  chunk: Buffer;
  finalize: boolean;
}): Promise<GeminiFileHandle | null> {
  const res = await fetch(params.uploadUrl, {
    method: "POST",
    signal: AbortSignal.timeout(60_000),
    headers: {
      "Content-Length": String(params.chunk.length),
      "X-Goog-Upload-Offset": String(params.offset),
      "X-Goog-Upload-Command": params.finalize ? "upload, finalize" : "upload",
    },
    body: new Uint8Array(params.chunk),
  });
  if (!res.ok) throw await geminiError(res);
  if (!params.finalize) return null;
  const json = (await res.json().catch(() => ({}))) as { file?: GeminiFileHandle };
  if (!json.file?.uri || !json.file?.name) {
    throw new ProviderCallError("رفع الفيديو لـ Gemini ما اكتملش. جرّب تاني.");
  }
  return json.file;
}

export async function waitGeminiFileActive(params: {
  apiKey: string;
  fileName: string;
  timeoutMs?: number;
}): Promise<void> {
  const deadline = Date.now() + (params.timeoutMs ?? 120_000);
  for (;;) {
    const res = await fetch(
      `${BASE}/v1beta/${params.fileName}?key=${encodeURIComponent(params.apiKey)}`,
      { signal: AbortSignal.timeout(30_000) }
    );
    if (!res.ok) throw await geminiError(res);
    const json = (await res.json()) as { state?: string };
    if (json.state === "ACTIVE") return;
    if (json.state === "FAILED") {
      throw new ProviderCallError("Gemini مقدرش يعالج الفيديو ده. جرّب ملف MP4 تاني.");
    }
    if (Date.now() > deadline) {
      throw new ProviderCallError("معالجة الفيديو عند Gemini أخدت وقت طويل. جرّب تاني بعد شوية.", {
        retryable: true,
        timedOut: true,
      });
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
}

export async function deleteGeminiFile(params: { apiKey: string; fileName: string }): Promise<void> {
  try {
    await fetch(`${BASE}/v1beta/${params.fileName}?key=${encodeURIComponent(params.apiKey)}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    // Best effort: Gemini auto-deletes uploaded files after 48h anyway.
  }
}

const ANALYSIS_PROMPT = `شاهد واسمع الفيديو المرفق كاملاً (صورة وصوت). حلّل الصوت بدقة ولا تخترع أي كلام لم يُقل:
- transcript: كل الكلام المنطوق حرفياً قدر الإمكان مع startSec/endSec بالثواني. لو مفيش كلام، قائمة فاضية.
- spokenHook: أول جملة منطوقة بالحرف (أو "" لو مفيش).
- deliveryTone وspeakingSpeed وpauses (وقفات ملحوظة بوقتها ومدتها).
- music: هل فيه موسيقى؟ soundName اسم الأغنية/الصوت فقط لو متعرف عليه فعلاً وإلا "". description وصف الموسيقى، genreAndMood، startsAtSec، volumeVsVoice مقارنة بصوت الكلام.
- soundEffects: مؤثرات بالثانية. syncWithCuts: تزامن الصوت مع القطعات البصرية.
- summary وstructureNotes وreusablePattern (بنية قابلة لإعادة الاستخدام بدون نسخ الكلام).
أرجع JSON فقط بالشكل:
{"summary":"...","durationSec":0,"transcript":[{"startSec":0,"endSec":2,"text":"..."}],"spokenHook":"...","deliveryTone":"...","speakingSpeed":"...","pauses":[{"atSec":0,"durationSec":0,"note":"..."}],"music":{"present":true,"soundName":"","description":"...","genreAndMood":"...","startsAtSec":0,"volumeVsVoice":"..."},"soundEffects":[{"atSecond":0,"description":"..."}],"syncWithCuts":"...","structureNotes":"...","reusablePattern":"..."}`;

export async function analyzeGeminiVideo(params: {
  apiKey: string;
  model: string;
  fileUri: string;
  mimeType: string;
}): Promise<{ analysis: VideoAudioAnalysis; model: string }> {
  const models = [...new Set([params.model, DEFAULT_GEMINI_MODEL])];
  let lastError: unknown;
  for (const model of models) {
    try {
      const res = await fetch(
        `${BASE}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
        {
          method: "POST",
          signal: AbortSignal.timeout(180_000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { fileData: { mimeType: params.mimeType, fileUri: params.fileUri } },
                  { text: ANALYSIS_PROMPT },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2,
              maxOutputTokens: 8192,
            },
          }),
        }
      );
      if (!res.ok) throw await geminiError(res);
      const json = await res.json();
      const text =
        json.candidates?.[0]?.content?.parts
          ?.map((p: { text?: string }) => p.text ?? "")
          .join("") || "{}";
      return { analysis: VideoAudioAnalysisSchema.parse(parseModelJson(text)), model };
    } catch (err) {
      lastError = err;
      if (err instanceof ProviderCallError && !err.retryable) throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("تعذر تحليل الفيديو");
}

/** Aggregate repeated sounds from analyses + sound trends. Pure, testable. */
export function aggregateTrendingSounds(
  analyses: Array<{ analysisJson: string | null; fileName: string; createdAt: number }>,
  soundTrends: Array<{ title: string; description: string; lastSeenAt: number }>
): Array<{ name: string; description: string; count: number; lastSeenAt: number; sources: string[] }> {
  const map = new Map<string, { name: string; description: string; count: number; lastSeenAt: number; sources: string[] }>();
  const add = (name: string, description: string, at: number, source: string) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toLowerCase().replace(/\s+/g, " ");
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.lastSeenAt = Math.max(existing.lastSeenAt, at);
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (!existing.description && description) existing.description = description;
    } else {
      map.set(key, { name: clean, description, count: 1, lastSeenAt: at, sources: [source] });
    }
  };
  for (const row of analyses) {
    if (!row.analysisJson) continue;
    try {
      const a = JSON.parse(row.analysisJson) as VideoAudioAnalysis;
      if (!a.music?.present) continue;
      // Named sound if identified; otherwise the music description itself,
      // so repeats of the same described sound still aggregate honestly.
      add(a.music.soundName || a.music.description, a.music.genreAndMood || a.music.description, row.createdAt, `فيديو محلل: ${row.fileName}`);
    } catch {
      // Skip malformed stored analysis.
    }
  }
  for (const t of soundTrends) add(t.title, t.description, t.lastSeenAt, "تريند صوت مرصود");
  return [...map.values()].sort((a, b) => b.count - a.count || b.lastSeenAt - a.lastSeenAt);
}
