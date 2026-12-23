import crypto from "node:crypto";
import { and, desc, eq, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { ScopedRepository } from "@/db/scoped";
import {
  ideas,
  knowledgeEntries,
  platformRules,
  trends,
} from "@/db/schema";
import {
  CandidatesResponseSchema,
  CritiquesResponseSchema,
  FinalIdeasResponseSchema,
  GeneratedIdea,
  GeneratedIdeaSchema,
} from "./types";
import { PROMPT_VERSION, STAGE_PROMPTS, buildSystemPrompt } from "./prompts/v1";
import { getSpendingStatus, recordAIUsage } from "./cost";
import { detectConfiguredProvider, generateStructuredWithRetry } from "./providers/live";
import {
  mockCritiqueCandidates,
  mockGenerateCandidates,
  mockRefineIdeas,
} from "./providers/mock";
import { wrapUntrustedForPrompt } from "@/trends/safety";


const CANDIDATES_SCHEMA_HINT = `{"candidates":[{"id":"candidate-1","title":"...","angle":"...","trendId":null,"hookPreview":"...","requiresEquipment":"...","fitReason":"..."}]}`;
const CRITIQUES_SCHEMA_HINT = `{"critiques":[{"candidateId":"candidate-1","marketerPass":true,"scrollerPass":true,"rejectionReasons":[],"improvementHint":"...","overallScore":80}]}`;
const FINAL_SCHEMA_HINT = `{"ideas":[{"title":"...","oneSentenceConcept":"...","targetViewer":"...","trendCitation":null,"hooks":["...","...","..."],"shotList":[{"secondRange":"0-2","shotType":"...","visualAction":"...","spokenLine":"...","onScreenText":"..."}],"spokenScript":"...","onScreenText":["..."],"cameraAndEditing":"...","soundGuidance":"...","audioPlan":{"whatToSay":"...","deliveryTone":"...","paceAndPauses":"...","music":"...","musicStartsAtSecond":0,"soundEffects":[{"atSecond":0,"description":"..."}],"syncNotes":"..."},"endingAndCta":"...","platformAdaptations":[{"platform":"tiktok","platformNameAr":"تيك توك","title":null,"caption":"...","hashtags":["#..."],"coverText":"...","suggestedLength":"30 ثانية","soundGuidance":"...","postingNote":"...","warnings":[]}],"whyItMayWork":"...","whatCouldMakeItFail":"...","effortLevel":"low","urgencyWindow":"...","fallbackVersion":"...","rubric":{"hookStrength":8,"profileRelevance":8,"freshness":7,"originality":7,"shareability":7,"feasibility":9,"goalFit":8,"judgementNote":"..."}}],"honestNote":"..."}`;

export interface RunIdeaPipelineInput {
  repo: ScopedRepository;
  profileId: string;
  mode: "suggest" | "improve" | "ride_trend" | "pasted_link" | "content_week";
  targetCount?: number;
  trendId?: string;
  userIdeaText?: string;
  pastedLinkMeta?: {
    url: string;
    title?: string;
    authorName?: string;
    platform?: string;
  };
  jobId?: string;
  /** Overall server deadline budget; default 280s (route maxDuration 300). */
  deadlineMs?: number;
  /** Critique stage toggle; default on unless AI_ENABLE_CRITIQUE=false. */
  critique?: boolean;
}

export const GENERATION_DEADLINE_MS = 280_000;

export interface RunIdeaPipelineOutput {
  ideas: Array<typeof ideas.$inferSelect>;
  dataOrigin: "real_ai" | "mock_ai";
  providerName: string;
  providerSource: "user" | "server" | "mock";
  modelName: string;
  honestNote: string | null;
  staleDataWarning: string | null;
}

function updateJob(
  repo: ScopedRepository,
  jobId: string | undefined,
  step: string,
  pct: number,
  logEntry: string
) {
  if (!jobId) return;
  const job = repo.getJob(jobId);
  const logs: string[] = JSON.parse(job.stepsLogJson || "[]");
  logs.push(logEntry);
  repo.updateJobProgress(jobId, {
    currentStep: step,
    progressPct: pct,
    stepsLog: logs,
  });
}

export function selectEligibleTrends(params: {
  allTrends: Array<typeof trends.$inferSelect>;
  allowPoliticsReligion: boolean;
  forbiddenTopics: string[];
  niche: string;
  explicitTrendId?: string;
}) {
  const forbiddenLower = params.forbiddenTopics.map((f) => f.toLowerCase());
  return params.allTrends
    .filter((t) => {
      if (t.isBlocked === 1) return false;
      if (t.stage === "expired") return false;
      if (t.requiresHumanReview === 1) return false;
      const flags: string[] = JSON.parse(t.safetyFlagsJson || "[]");
      if (
        !params.allowPoliticsReligion &&
        (flags.includes("political") || flags.includes("religious"))
      ) {
        return false;
      }
      if (t.type === "meme" && t.memeDetailsJson) {
        try {
          const meme = JSON.parse(t.memeDetailsJson) as { verificationStatus?: string };
          if (meme.verificationStatus === "unverified") return false;
        } catch {
          return false;
        }
      }
      const titleLower = t.title.toLowerCase();
      if (forbiddenLower.some((f) => f && titleLower.includes(f))) return false;
      return true;
    })
    .sort((a, b) => {
      if (params.explicitTrendId) {
        if (a.id === params.explicitTrendId) return -1;
        if (b.id === params.explicitTrendId) return 1;
      }
      // Favor emerging & rising over peak & fading
      const stageBoost: Record<string, number> = {
        emerging: 15,
        rising: 12,
        peak: 5,
        fading: -15,
        expired: -100,
      };
      const aScore = a.score + (stageBoost[a.stage] ?? 0);
      const bScore = b.score + (stageBoost[b.stage] ?? 0);
      return bScore - aScore;
    });
}

export async function runIdeaPipeline(
  input: RunIdeaPipelineInput
): Promise<RunIdeaPipelineOutput> {
  const { repo, profileId, mode, jobId } = input;
  const pipelineStart = Date.now();
  const deadlineAt = pipelineStart + (input.deadlineMs ?? GENERATION_DEADLINE_MS);
  const logStage = (stage: string, model: string, startedAt: number, error?: unknown) =>
    console[error ? "error" : "info"](JSON.stringify({ stage, model, durationMs: Date.now() - startedAt, ...(error ? { error: error instanceof Error ? error.message : String(error) } : {}) }));
  const db = getDb();
  const targetCount = mode === "content_week" ? 7 : mode === "improve" ? 2 : input.targetCount ?? 3;

  // Step 1: Load profile, approved KB, platform rules, past feedback & rejected ideas
  updateJob(repo, jobId, "جاري تحميل ملفك والقواعد المعتمدة...", 15, "تحميل الملف الشخصي وقواعد المنصات");
  const profile = repo.getProfile(profileId);
  const rules = db.select().from(platformRules).all();
  const approvedKb = db
    .select()
    .from(knowledgeEntries)
    .where(eq(knowledgeEntries.status, "approved"))
    .all();

  const pastFeedback = repo.listFeedback(profileId);
  const pastIdeas = repo.listIdeas({ profileId, limit: 30 });
  const rejectedIdeaIds = new Set(
    pastFeedback.filter((f) => f.action === "reject").map((f) => f.ideaId)
  );
  const rejectedTitles = pastIdeas
    .filter((i) => rejectedIdeaIds.has(i.id) || i.status === "rejected")
    .map((i) => i.title);
  const recentTitles = pastIdeas.slice(0, 10).map((i) => i.title);

  // Step 2: Select candidate trends
  updateJob(repo, jobId, "اختيار التريندات النشطة المناسبة لتخصصك...", 30, "فلترة التريندات الآمنة والنشطة");
  const allDbTrends = db
    .select()
    .from(trends)
    .where(ne(trends.stage, "expired"))
    .orderBy(desc(trends.score))
    .limit(60)
    .all();

  const eligibleTrends = selectEligibleTrends({
    allTrends: allDbTrends,
    allowPoliticsReligion: profile.allowPoliticsReligion === 1,
    forbiddenTopics: JSON.parse(profile.forbiddenTopicsJson || "[]"),
    niche: profile.niche,
    explicitTrendId: input.trendId,
  });

  if (mode === "ride_trend" && input.trendId) {
    const requested = allDbTrends.find((t) => t.id === input.trendId);
    if (!requested) {
      throw new Error("التريند المطلوب غير موجود أو منتهي الصلاحية");
    }
    if (!eligibleTrends.some((t) => t.id === input.trendId)) {
      throw new Error("هذا التريند غير متاح للتوليد (إما غير مؤكد أو مقيد بأمان المحتوى)");
    }
  }

  const candidateTrends =
    mode === "ride_trend" && input.trendId
      ? eligibleTrends.filter((t) => t.id === input.trendId)
      : eligibleTrends.slice(0, 10);

  // Check staleness (> 72 hours old)
  const now = Date.now();
  const newestTrendAt = candidateTrends.reduce(
    (max, t) => Math.max(max, t.lastSeenAt),
    0
  );
  const staleDataWarning =
    candidateTrends.length === 0
      ? "لا توجد تريندات نشطة حالياً في قاعدة البيانات — الأفكار مبنية كأفكار دائمة الصلاحية (Evergreen) ومصممة لتخصصك."
      : now - newestTrendAt > 1000 * 60 * 60 * 72
        ? "تنبيه: أحدث تريند مرصود أقدم من 72 ساعة؛ يُنصح بتحديث المصادر من لوحة التحكم."
        : null;

  // Check AI provider (user BYOK Gemini key takes priority) & spending limit
  const userGeminiConfig = repo.getUserGeminiConfig();
  const isUsingUserKey = Boolean(userGeminiConfig?.apiKey);
  const provider = detectConfiguredProvider(userGeminiConfig);
  const providerSource: "user" | "server" | "mock" =
    provider === "mock" ? "mock" : isUsingUserKey ? "user" : "server";

  if (provider !== "mock" && !isUsingUserKey) {
    const spend = getSpendingStatus();
    if (spend.blocked) {
      throw new Error(
        `تم إيقاف توليد الذكاء الاصطناعي مؤقتاً لوصول حد الإنفاق (${
          spend.dailyExceeded ? `اليومي $${spend.dailySpentUsd}/$${spend.dailyLimitUsd}` : `الشهري $${spend.monthlySpentUsd}/$${spend.monthlyLimitUsd}`
        }). يمكنك إضافة مفتاح Gemini API الخاص بك في الإعدادات للاستمرار فوراً.`
      );
    }
  }

  // Audio insights from videos the user actually analyzed (حلّل فيديو):
  // tone/music/SFX patterns feed generation; treated as untrusted data.
  const audioInsights = repo
    .listVideoAnalyses(profileId, 5)
    .filter((a) => a.status === "completed" && a.analysisJson)
    .map((a) => {
      try {
        const an = JSON.parse(a.analysisJson!) as {
          spokenHook?: string; deliveryTone?: string; speakingSpeed?: string;
          music?: { present?: boolean; soundName?: string; description?: string };
          soundEffects?: Array<{ atSecond: number; description: string }>;
          syncWithCuts?: string; reusablePattern?: string;
        };
        return [
          an.spokenHook ? `spokenHookPattern: ${an.spokenHook}` : "",
          an.deliveryTone ? `tone: ${an.deliveryTone}` : "",
          an.speakingSpeed ? `speed: ${an.speakingSpeed}` : "",
          an.music?.present ? `music: ${an.music.soundName || an.music.description || ""}` : "music: none",
          an.soundEffects?.length ? `sfx: ${an.soundEffects.map((e) => `${e.atSecond}s ${e.description}`).join("; ")}` : "",
          an.syncWithCuts ? `sync: ${an.syncWithCuts}` : "",
          an.reusablePattern ? `pattern: ${an.reusablePattern}` : "",
        ].filter(Boolean).join(" | ");
      } catch { return ""; }
    })
    .filter(Boolean);
  const audioInsightsStr = audioInsights.length
    ? wrapUntrustedForPrompt("audio_insights", audioInsights.join("\n"))
    : "NONE (no analyzed videos yet — design the audio plan from the profile only, never invent a trending sound name)";

  let finalIdeasData: GeneratedIdea[] = [];
  let honestNote: string | null = null;
  let dataOrigin: "real_ai" | "mock_ai" = "mock_ai";
  let providerName = "mock";
  let modelName = "mock-egyptian-studio-v1";

  // Capped so the 3 sequential model calls stay inside the server time
  // budget (content_week used to ask for 21 candidates and time out).
  const candidateCount = Math.min(Math.max(targetCount * 2, 6), 12);

  if (provider === "mock") {
    // Step 3: Generate >= 3x candidates
    updateJob(repo, jobId, `توليد ${candidateCount} زوايا مرشحة...`, 48, `توليد ${candidateCount} مرشحاً`);
    const mockCtx = {
      profile,
      candidateTrends,
      rules,
      rejectedTitles: [...rejectedTitles, ...recentTitles],
      mode,
      userIdeaText: input.userIdeaText,
      pastedLinkMeta: input.pastedLinkMeta,
    };
    const candidates = mockGenerateCandidates(mockCtx, candidateCount);

    // Step 4 & 5: Critique & Reject
    updateJob(repo, jobId, "نقد المرشحات كمسوق صارم وكمشاهد سريع...", 68, "نقد مزدوج واستبعاد الأفكار الضعيفة");
    const critiques = mockCritiqueCandidates(mockCtx, candidates);
    const passingIds = new Set(
      critiques.filter((c) => c.marketerPass && c.scrollerPass).map((c) => c.candidateId)
    );
    const survivors = candidates.filter((c) => passingIds.has(c.id)).slice(0, targetCount);

    // Step 6: Refine & structure
    updateJob(repo, jobId, "كتابة السيناريو وتكييف المنصات...", 85, `تطوير ${survivors.length} أفكار ناجية`);
    const refined = mockRefineIdeas(mockCtx, survivors);
    finalIdeasData = refined.ideas;
    honestNote = refined.honestNote ?? null;

    recordAIUsage({
      userId: repo.userId,
      profileId,
      operation: `pipeline_${mode}`,
      provider: "mock",
      model: modelName,
      tier: "mock",
      promptVersion: PROMPT_VERSION,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      latencyMs: 25,
      success: true,
    });
  } else {
    dataOrigin = "real_ai";
    providerName = provider;
    const systemPrompt = buildSystemPrompt(profile.dialect);

    const profileContextStr = JSON.stringify({
      name: profile.name,
      creatorType: profile.creatorType,
      niche: profile.niche,
      subNiche: profile.subNiche,
      targetAudience: profile.targetAudience,
      country: profile.country,
      dialect: profile.dialect,
      goal: profile.goal,
      platforms: JSON.parse(profile.platformsJson || "[]"),
      cameraMode: profile.cameraMode,
      availablePeoplePlaces: profile.availablePeoplePlaces,
      equipment: profile.equipment,
      timePerVideo: profile.timePerVideo,
      budget: profile.budget,
      tone: profile.tone,
      forbiddenTopics: JSON.parse(profile.forbiddenTopicsJson || "[]"),
      rejectedPastIdeas: rejectedTitles.slice(0, 8),
      recentIdeasToAvoidRepeating: recentTitles.slice(0, 8),
    });

    const trendsPromptStr = candidateTrends
      .map((t) =>
        [
          `ID: ${t.id}`,
          `Type: ${t.type}`,
          `Stage: ${t.stage}`,
          `Score: ${t.score}`,
          `Title: ${wrapUntrustedForPrompt("trend_title", t.title)}`,
          `Desc: ${wrapUntrustedForPrompt("trend_desc", t.description)}`,
        ].join(" | ")
      )
      .join("\n");

    const kbPromptStr = approvedKb
      .map((k) => `[${k.platform}] ${k.statement} (source: ${k.source})`)
      .join("\n");

    const rulesPromptStr = rules
      .map(
        (r) =>
          `${r.platform}: length=${r.suggestedLengthSec}, maxHashtags=${r.maxHashtags}, watermark=${r.watermarkWarning}`
      )
      .join("\n");

    // Step 3: Generate >= 3x candidates (fast tier)
    updateJob(repo, jobId, `توليد ${candidateCount} زوايا مرشحة...`, 45, `توليد ${candidateCount} مرشحاً بالذكاء الاصطناعي`);
    const genRes = await generateStructuredWithRetry({
      provider,
      tier: "fast",
      systemPrompt,
      userPrompt: `${STAGE_PROMPTS.generateCandidates(candidateCount)}\n\nProfile:\n${profileContextStr}\n\nAvailable Verified Trends:\n${trendsPromptStr || "NONE"}\n\nExtra User Input:\n${wrapUntrustedForPrompt("user_input", input.userIdeaText || input.pastedLinkMeta?.title || "")}`,
      schema: CandidatesResponseSchema,
      schemaHint: CANDIDATES_SCHEMA_HINT,
      userConfig: userGeminiConfig,
      deadlineAt,
      stage: "candidates",
    });
    recordAIUsage({
      userId: repo.userId,
      profileId,
      operation: `candidates_${mode}`,
      provider,
      model: genRes.model,
      tier: "fast",
      promptVersion: PROMPT_VERSION,
      inputTokens: genRes.inputTokens,
      outputTokens: genRes.outputTokens,
      costUsd: isUsingUserKey ? 0 : genRes.costUsd,
      latencyMs: genRes.latencyMs,
      success: true,
    });

    // Step 4 & 5: Critique candidates (fast tier, optional)
    const critiqueEnabled = input.critique ?? process.env.AI_ENABLE_CRITIQUE !== "false";
    let survivors = genRes.data.candidates.slice(0, targetCount);
    if (critiqueEnabled) {
      updateJob(repo, jobId, "نقد المرشحات كمسوق صارم وكمشاهد سريع...", 65, "نقد واستبعاد الأفكار الضعيفة");
      const critStarted = Date.now();
      try {
        const critRes = await generateStructuredWithRetry({
          provider,
          tier: "fast",
          systemPrompt,
          userPrompt: `${STAGE_PROMPTS.critiqueCandidates}\n\nProfile:\n${profileContextStr}\n\nCandidates:\n${JSON.stringify(genRes.data.candidates)}`,
          schema: CritiquesResponseSchema,
          schemaHint: CRITIQUES_SCHEMA_HINT,
          userConfig: userGeminiConfig,
          deadlineAt,
          stage: "critique",
        });
        logStage("critique", critRes.model, critStarted);
        recordAIUsage({
          userId: repo.userId,
          profileId,
          operation: `critique_${mode}`,
          provider,
          model: critRes.model,
          tier: "fast",
          promptVersion: PROMPT_VERSION,
          inputTokens: critRes.inputTokens,
          outputTokens: critRes.outputTokens,
          costUsd: isUsingUserKey ? 0 : critRes.costUsd,
          latencyMs: critRes.latencyMs,
          success: true,
        });
        const passMap = new Map(critRes.data.critiques.map((c) => [c.candidateId, c]));
        survivors = genRes.data.candidates
          .filter((c) => {
            const cr = passMap.get(c.id);
            return cr ? cr.marketerPass && cr.scrollerPass : false;
          })
          .slice(0, targetCount);
        if (!survivors.length) {
          survivors = [...genRes.data.candidates]
            .sort((a, b) => (passMap.get(b.id)?.overallScore ?? 0) - (passMap.get(a.id)?.overallScore ?? 0))
            .slice(0, targetCount);
        }
      } catch (err) {
        logStage("critique", provider, critStarted, err);
        throw err;
      }
    } else {
      updateJob(repo, jobId, "تخطي مرحلة النقد (اختيارية) وكتابة الأفكار...", 65, "النقد متعطل بالإعدادات");
      logStage("critique_skipped", provider, Date.now());
    }

    // Step 6: Refine survivors in parallel, one request per idea (strong tier)
    updateJob(repo, jobId, "كتابة السيناريو الكامل وتكييف المنصات لكل فكرة بالتوازي...", 85, "صياغة الأفكار النهائية بالتوازي");
    const modePrompt =
      mode === "improve"
        ? STAGE_PROMPTS.improveIdea
        : mode === "pasted_link"
          ? STAGE_PROMPTS.pastedLink
          : mode === "content_week"
            ? STAGE_PROMPTS.contentWeek
            : STAGE_PROMPTS.refineAndStructure;

    const refineOne = async (candidate: (typeof survivors)[number], index: number) => {
      const started = Date.now();
      try {
        const res = await generateStructuredWithRetry({
          provider,
          tier: "strong",
          systemPrompt,
          userPrompt: `${modePrompt}\n\nReturn exactly ONE idea for this single candidate.\n\nProfile:\n${profileContextStr}\n\nApproved Algorithm Knowledge:\n${kbPromptStr}\n\nPlatform Rules:\n${rulesPromptStr}\n\nCandidate:\n${JSON.stringify(candidate)}\n\nVerified Trends:\n${trendsPromptStr}\n\nAudio Insights From Analyzed Videos (use for the audioPlan section: what to say, delivery tone, music/SFX by second; reuse structure, never copy wording):\n${audioInsightsStr}`,
          schema: FinalIdeasResponseSchema,
          schemaHint: FINAL_SCHEMA_HINT,
          userConfig: userGeminiConfig,
          deadlineAt,
          stage: `refine_${index + 1}`,
        });
        logStage(`refine_${index + 1}`, res.model, started);
        recordAIUsage({
          userId: repo.userId,
          profileId,
          operation: `refine_${mode}`,
          provider,
          model: res.model,
          tier: "strong",
          promptVersion: PROMPT_VERSION,
          inputTokens: res.inputTokens,
          outputTokens: res.outputTokens,
          costUsd: isUsingUserKey ? 0 : res.costUsd,
          latencyMs: res.latencyMs,
          success: true,
        });
        return res;
      } catch (err) {
        logStage(`refine_${index + 1}`, provider, started, err);
        throw err;
      }
    };
    // Bounded concurrency (3) so content_week does not burst the provider.
    const refineResults: Awaited<ReturnType<typeof refineOne>>[] = [];
    for (let i = 0; i < survivors.length; i += 3) {
      refineResults.push(...(await Promise.all(survivors.slice(i, i + 3).map((c, j) => refineOne(c, i + j)))));
    }
    modelName = refineResults[0]?.model ?? modelName;
    finalIdeasData = refineResults.flatMap((r) => r.data.ideas.slice(0, 1));
    honestNote = refineResults.find((r) => r.data.honestNote)?.data.honestNote ?? null;
    logStage("pipeline_total", modelName, pipelineStart);
  }

  // Step 7: Validate schema & verify every cited trendId actually exists in DB and is not expired/unverified
  updateJob(repo, jobId, "التحقق من صحة البيانات والمصادر...", 95, "التحقق من وجود كل تريند مذكور في قاعدة البيانات");
  const validTrendMap = new Map(candidateTrends.map((t) => [t.id, t]));
  const verifiedIdeas: GeneratedIdea[] = [];

  for (const idea of finalIdeasData) {
    const parsed = GeneratedIdeaSchema.safeParse(idea);
    if (!parsed.success) continue;

    const item = parsed.data;
    if (item.trendCitation) {
      const dbTrend = validTrendMap.get(item.trendCitation.trendId);
      if (!dbTrend) {
        // Strip fabricated/unknown trend citation rather than letting an invented trend through
        item.trendCitation = null;
      } else {
        // Authoritatively overwrite citation metadata from DB so AI cannot alter dates/sources
        const links = JSON.parse(dbTrend.sourceLinksJson || "[]") as Array<{
          sourceName?: string;
          url?: string | null;
          collectedAt?: string;
        }>;
        item.trendCitation = {
          trendId: dbTrend.id,
          title: dbTrend.title,
          sourceName: links[0]?.sourceName ?? "مصدر مرصود",
          sourceUrl: links[0]?.url ?? null,
          collectedAt: links[0]?.collectedAt ?? new Date(dbTrend.lastSeenAt).toISOString(),
          stage: dbTrend.stage as "emerging" | "rising" | "peak" | "fading" | "expired",
          confidence: dbTrend.confidence,
          dataOrigin: dbTrend.dataOrigin as "real" | "manual" | "mock",
        };
      }
    }
    verifiedIdeas.push(item);
  }

  // Persist verified ideas via ScopedRepository
  const savedRows: Array<typeof ideas.$inferSelect> = [];
  const createdAt = Date.now();
  for (const item of verifiedIdeas) {
    const id = crypto.randomUUID();
    const saved = repo.saveIdeaRecord({
      id,
      profileId,
      mode,
      trendId: item.trendCitation?.trendId ?? null,
      title: item.title,
      oneSentenceConcept: item.oneSentenceConcept,
      targetViewer: item.targetViewer,
      trendCitationJson: item.trendCitation ? JSON.stringify(item.trendCitation) : null,
      hooksJson: JSON.stringify(item.hooks),
      shotListJson: JSON.stringify(item.shotList),
      spokenScript: item.spokenScript,
      onScreenTextJson: JSON.stringify(item.onScreenText),
      cameraAndEditing: item.cameraAndEditing,
      soundGuidance: item.soundGuidance,
      audioPlanJson: JSON.stringify(item.audioPlan),
      endingAndCta: item.endingAndCta,
      platformAdaptationsJson: JSON.stringify(item.platformAdaptations),
      whyItMayWork: item.whyItMayWork,
      whatCouldMakeItFail: item.whatCouldMakeItFail,
      effortLevel: item.effortLevel,
      urgencyWindow: item.urgencyWindow,
      fallbackVersion: item.fallbackVersion,
      rubricJson: JSON.stringify(item.rubric),
      status: "new",
      dataOrigin,
      providerName,
      modelName,
      promptVersion: PROMPT_VERSION,
      createdAt,
      updatedAt: createdAt,
    });
    savedRows.push(saved);
  }

  if (jobId) {
    repo.updateJobProgress(jobId, {
      status: "completed",
      currentStep: "اكتمل توليد الأفكار بنجاح",
      progressPct: 100,
      resultIdeaIds: savedRows.map((r) => r.id),
      explanation: honestNote ?? staleDataWarning ?? undefined,
    });
  }

  return {
    ideas: savedRows,
    dataOrigin,
    providerName,
    providerSource,
    modelName,
    honestNote,
    staleDataWarning,
  };
}
