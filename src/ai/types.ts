import { z } from "zod";

// Models frequently return semantically-correct JSON with harmless shape
// drift: numbers as strings, a single object instead of a one-item array,
// Arabic enum labels, missing optional copy, 2 or 4 hooks instead of 3.
// Repair that drift here instead of failing the whole generation; genuinely
// empty core content still fails validation below.
const asRecord = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const text = (fallback = "") =>
  z.preprocess(
    (v) => (v == null ? fallback : typeof v === "string" ? v.trim() : String(v)),
    z.string()
  );
const requiredText = (fallback: string, min = 1) =>
  z.preprocess(
    (v) => {
      const s = v == null ? "" : typeof v === "string" ? v.trim() : String(v).trim();
      return s.length >= min ? s : fallback;
    },
    z.string().min(min)
  );
const clampedNumber = (min: number, max: number, fallback: number) =>
  z.preprocess((v) => {
    const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d.-]/g, ""));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }, z.number().min(min).max(max));
const boolValue = z.preprocess((v) => {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return /^(true|yes|نعم|صح|1)$/i.test(String(v ?? "").trim());
}, z.boolean());
const stringArray = z.preprocess((v) => {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  if (typeof v === "string") return v.split(/\n|،|,/).map((x) => x.trim()).filter(Boolean);
  return v == null ? [] : [String(v)];
}, z.array(z.string()));
const arrayOf = <T extends z.ZodTypeAny>(item: T) =>
  z.preprocess((v) => (Array.isArray(v) ? v : v == null ? [] : [v]), z.array(item));

const platformEnum = z.preprocess((v) => {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("instagram") || s.includes("انست")) return "instagram_reels";
  if (s.includes("youtube") || s.includes("يوتيوب")) return "youtube_shorts";
  if (s.includes("facebook") || s.includes("فيسبوك")) return "facebook_reels";
  return "tiktok";
}, z.enum(["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"]));
const effortEnum = z.preprocess((v) => {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("high") || s.includes("عال") || s.includes("صعب")) return "high";
  if (s.includes("medium") || s.includes("متوسط")) return "medium";
  return "low";
}, z.enum(["low", "medium", "high"]));
const stageEnum = z.preprocess((v) => {
  const s = String(v ?? "").toLowerCase();
  return ["emerging", "rising", "peak", "fading", "expired"].includes(s) ? s : "rising";
}, z.enum(["emerging", "rising", "peak", "fading", "expired"]));
const originEnum = z.preprocess((v) => {
  const s = String(v ?? "").toLowerCase();
  return ["real", "manual", "mock"].includes(s) ? s : "real";
}, z.enum(["real", "manual", "mock"]));

export const ShotItemSchema = z.preprocess(
  (v) => (typeof v === "string" ? { visualAction: v, spokenLine: v } : asRecord(v)),
  z.object({
    secondRange: requiredText("0-3 ثوانٍ"),
    shotType: requiredText("لقطة قريبة"),
    visualAction: requiredText("تنفيذ الفكرة أمام الكاميرا"),
    spokenLine: text(),
    onScreenText: text(),
  })
);

export const PlatformAdaptationSchema = z.preprocess(
  (v) => asRecord(v),
  z.object({
    platform: platformEnum,
    platformNameAr: text("تيك توك"),
    title: z.preprocess((v) => (v == null ? null : String(v)), z.string().nullable()),
    caption: requiredText("شوف الفكرة للآخر وقولنا رأيك"),
    hashtags: stringArray,
    coverText: requiredText("فكرة تستحق المشاهدة"),
    suggestedLength: requiredText("30 ثانية"),
    soundGuidance: requiredText("صوت طبيعي واضح"),
    postingNote: requiredText("انشر في وقت نشاط جمهورك"),
    warnings: stringArray,
  })
);

export const IdeaRubricSchema = z.preprocess(
  (v) => asRecord(v),
  z.object({
    hookStrength: clampedNumber(1, 10, 7),
    profileRelevance: clampedNumber(1, 10, 7),
    freshness: clampedNumber(1, 10, 6),
    originality: clampedNumber(1, 10, 7),
    shareability: clampedNumber(1, 10, 6),
    feasibility: clampedNumber(1, 10, 8),
    goalFit: clampedNumber(1, 10, 7),
    judgementNote: requiredText("تقدير مبدئي قابل للتجربة والقياس"),
  })
);

export const TrendCitationSchema = z.object({
  trendId: z.string().min(1),
  title: z.string().min(1),
  sourceName: z.string().min(1),
  sourceUrl: z.string().nullable(),
  collectedAt: z.string().min(1),
  stage: stageEnum,
  confidence: clampedNumber(0, 1, 0.5),
  dataOrigin: originEnum,
});

const trendCitationOrNull = z.preprocess((v) => {
  const r = asRecord(v);
  // Incomplete citations are dropped; pipeline re-verifies real ones in DB.
  if (!r.trendId || !r.title) return null;
  return {
    ...r,
    sourceName: r.sourceName ?? "مصدر مرصود",
    sourceUrl: r.sourceUrl ?? null,
    collectedAt: r.collectedAt ?? new Date().toISOString(),
  };
}, TrendCitationSchema.nullable());

const secondValue = clampedNumber(0, 3600, 0);

export const AudioCueSchema = z.preprocess(
  (v) => (typeof v === "string" ? { description: v } : asRecord(v)),
  z.object({
    atSecond: secondValue,
    description: requiredText("مؤثر صوتي خفيف"),
  })
);

/** Per-idea «الصوت» plan: what to say, delivery tone, music/SFX by second. */
export const AudioPlanSchema = z.preprocess(
  (v) => asRecord(v),
  z.object({
    whatToSay: requiredText("قول الخطاف بصوتك الطبيعي في أول ثانيتين", 5),
    deliveryTone: requiredText("نبرة طبيعية حماسية بدون صراخ", 3),
    paceAndPauses: requiredText("إيقاع سريع مع وقفة قصيرة قبل النتيجة", 3),
    music: requiredText("موسيقى خفيفة تحت الصوت أو بدون موسيقى", 3),
    musicStartsAtSecond: secondValue,
    soundEffects: arrayOf(AudioCueSchema),
    syncNotes: requiredText("زامن المؤثرات مع القطعات البصرية", 3),
  })
);
export type AudioPlan = z.infer<typeof AudioPlanSchema>;

export const TranscriptSegmentSchema = z.preprocess(
  (v) => (typeof v === "string" ? { text: v } : asRecord(v)),
  z.object({
    startSec: secondValue,
    endSec: secondValue,
    text: text(),
  })
);

/** Result of Gemini watching + listening to an uploaded video. */
export const VideoAudioAnalysisSchema = z.preprocess(
  (v) => asRecord(v),
  z.object({
    summary: requiredText("تحليل فيديو", 3),
    durationSec: clampedNumber(0, 3600, 0),
    transcript: arrayOf(TranscriptSegmentSchema),
    spokenHook: text(),
    deliveryTone: text(),
    speakingSpeed: text(),
    pauses: arrayOf(
      z.preprocess(
        (v) => asRecord(v),
        z.object({
          atSec: secondValue,
          durationSec: clampedNumber(0, 60, 0),
          note: text(),
        })
      )
    ),
    music: z.preprocess(
      (v) => asRecord(v),
      z.object({
        present: boolValue,
        /** Identified song/sound name only if actually recognizable, else "". */
        soundName: text(),
        description: text(),
        genreAndMood: text(),
        startsAtSec: secondValue,
        volumeVsVoice: text(),
      })
    ),
    soundEffects: arrayOf(AudioCueSchema),
    syncWithCuts: text(),
    structureNotes: text(),
    reusablePattern: text(),
  })
);
export type VideoAudioAnalysis = z.infer<typeof VideoAudioAnalysisSchema>;

export const GeneratedIdeaSchema = z.preprocess(
  (v) => {
    const r = { ...asRecord(v) };
    const hooks = Array.isArray(r.hooks) ? r.hooks.map(String).filter((x) => x.trim().length >= 3) : [];
    while (hooks.length < 3) hooks.push(hooks[0] || String(r.title || "استنى للآخر، النتيجة تستاهل"));
    r.hooks = hooks.slice(0, 3);
    const shots = Array.isArray(r.shotList) ? [...r.shotList] : r.shotList ? [r.shotList] : [];
    while (shots.length < 3) shots.push({ visualAction: "استكمال تنفيذ الفكرة", spokenLine: "" });
    r.shotList = shots;
    if (!Array.isArray(r.platformAdaptations) || r.platformAdaptations.length === 0) {
      r.platformAdaptations = [{ platform: "tiktok", caption: r.title || "فكرة جديدة" }];
    }
    if (!Array.isArray(r.onScreenText) || r.onScreenText.length === 0) {
      r.onScreenText = [String(r.title || "فكرة جديدة")];
    }
    return r;
  },
  z.object({
    title: requiredText("فكرة فيديو جديدة", 3),
    oneSentenceConcept: requiredText("فكرة قصيرة واضحة قابلة للتصوير", 5),
    targetViewer: requiredText("الجمهور المستهدف", 3),
    trendCitation: trendCitationOrNull,
    hooks: z.array(z.string().min(3)).length(3),
    shotList: z.array(ShotItemSchema).min(3),
    spokenScript: requiredText("ابدأ بالخطاف ثم نفذ الفكرة واختم بدعوة للتفاعل", 10),
    onScreenText: z.array(z.string().min(1)).min(1),
    cameraAndEditing: requiredText("تصوير عمودي ثابت ومونتاج سريع", 5),
    soundGuidance: requiredText("صوت واضح", 3),
    audioPlan: AudioPlanSchema,
    endingAndCta: requiredText("قولنا رأيك في التعليقات", 3),
    platformAdaptations: z.array(PlatformAdaptationSchema).min(1),
    whyItMayWork: requiredText("لأنها واضحة وسريعة وقابلة للمشاركة", 5),
    whatCouldMakeItFail: requiredText("لو البداية كانت بطيئة أو غير واضحة", 5),
    effortLevel: effortEnum,
    urgencyWindow: requiredText("خلال هذا الأسبوع", 3),
    fallbackVersion: requiredText("نسخة أبسط بلقطة واحدة وكلام مباشر", 5),
    rubric: IdeaRubricSchema,
    scheduledDayLabel: z.preprocess((v) => (v == null ? undefined : String(v)), z.string().optional()),
  })
);

export const CandidateConceptSchema = z.preprocess(
  (v) => asRecord(v),
  z.object({
    id: text(),
    title: requiredText("فكرة مرشحة"),
    angle: requiredText("زاوية تنفيذ مباشرة"),
    trendId: z.preprocess((v) => (v == null || v === "" ? null : String(v)), z.string().nullable()),
    hookPreview: requiredText("استنى تشوف اللي هيحصل"),
    requiresEquipment: text("موبايل فقط"),
    fitReason: requiredText("مناسبة لتخصص الحساب"),
  })
);

export const CritiqueResultSchema = z.preprocess(
  (v) => asRecord(v),
  z.object({
    candidateId: text(),
    marketerPass: boolValue,
    scrollerPass: boolValue,
    rejectionReasons: stringArray,
    improvementHint: text(),
    overallScore: clampedNumber(0, 100, 60),
  })
);

export const CandidatesResponseSchema = z.preprocess(
  (v) => {
    const r = Array.isArray(v) ? { candidates: v } : { ...asRecord(v) };
    const list = Array.isArray(r.candidates) ? r.candidates : [];
    r.candidates = list.map((c, i) => ({ ...asRecord(c), id: asRecord(c).id || `candidate-${i + 1}` }));
    return r;
  },
  z.object({ candidates: z.array(CandidateConceptSchema).min(1) })
);

export const CritiquesResponseSchema = z.preprocess(
  (v) => (Array.isArray(v) ? { critiques: v } : asRecord(v)),
  z.object({ critiques: arrayOf(CritiqueResultSchema) })
);

export const FinalIdeasResponseSchema = z.preprocess(
  (v) => (Array.isArray(v) ? { ideas: v } : asRecord(v)),
  z.object({
    ideas: arrayOf(GeneratedIdeaSchema),
    honestNote: z.preprocess((v) => (v == null ? undefined : String(v)), z.string().optional()),
  }).refine((r) => r.ideas.length > 0, { message: "ideas must not be empty" })
);

export type GeneratedIdea = z.infer<typeof GeneratedIdeaSchema>;
export type CandidateConcept = z.infer<typeof CandidateConceptSchema>;
export type CritiqueResult = z.infer<typeof CritiqueResultSchema>;

export type ModelTier = "fast" | "strong";

export interface AICallResult<T> {
  data: T;
  provider: "mock" | "gemini" | "openai" | "anthropic";
  model: string;
  tier: ModelTier | "mock";
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  isMock: boolean;
}
