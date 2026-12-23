import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, isEphemeralDb, AppDatabase } from "./index";
import {
  appSettings,
  auditLogs,
  calendarItems,
  feedback,
  generationJobs,
  ideas,
  ideaVersions,
  knowledgeEntries,
  platformRules,
  profiles,
  results,
  sourceRuns,
  sources,
  trendObservations,
  trends,
  usageRecords,
  userAiSettings,
  users,
  videoAnalyses,
} from "./schema";
import type { AuthContext } from "@/lib/auth";
import {
  sanitizeProfileSnapshot,
  type ProfileSnapshot,
} from "@/lib/profile-snapshot";
import { decryptSecret, encryptSecret, maskApiKey } from "@/lib/crypto";
import { buildCanonicalKey } from "@/trends/dedup";
import { evaluateContentSafety, sanitizeUntrustedText } from "@/trends/safety";
import { computeTrendScore } from "@/trends/scoring";

export class AuthorizationError extends Error {
  statusCode: number;
  constructor(message = "غير مصرح لك بهذا الإجراء", statusCode = 403) {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
  }
}

export class ScopedRepository {
  private db: AppDatabase;
  private ctx: AuthContext;

  private constructor(ctx: AuthContext) {
    this.db = getDb();
    this.ctx = ctx;
  }

  static forUser(ctx: AuthContext | null): ScopedRepository {
    if (!ctx || !ctx.userId) {
      throw new AuthorizationError("يجب تسجيل الدخول أولاً", 401);
    }
    return new ScopedRepository(ctx);
  }

  static forAdmin(ctx: AuthContext | null): ScopedRepository {
    if (!ctx || !ctx.userId) {
      throw new AuthorizationError("يجب تسجيل الدخول أولاً", 401);
    }
    if (ctx.role !== "admin") {
      throw new AuthorizationError("هذا الإجراء متاح للمشرفين فقط", 403);
    }
    return new ScopedRepository(ctx);
  }

  get userId(): string {
    return this.ctx.userId;
  }

  get role(): "user" | "admin" {
    return this.ctx.role;
  }

  // ---- User Preferences ----
  getCurrentUser() {
    const row = this.db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        theme: users.theme,
        uiLanguage: users.uiLanguage,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, this.ctx.userId))
      .get();
    if (!row) throw new AuthorizationError("المستخدم غير موجود", 404);
    return row;
  }

  updateUserPreferences(data: {
    displayName?: string;
    theme?: "light" | "dark" | "system";
    uiLanguage?: "ar" | "en";
  }) {
    const now = Date.now();
    this.db
      .update(users)
      .set({ ...data, updatedAt: now })
      .where(eq(users.id, this.ctx.userId))
      .run();
    return this.getCurrentUser();
  }

  // ---- Profiles ----
  private findProfile(profileId: string) {
    return this.db
      .select()
      .from(profiles)
      .where(and(eq(profiles.id, profileId), eq(profiles.userId, this.ctx.userId)))
      .get();
  }

  /**
   * Restore a profile snapshot into an ephemeral (Vercel /tmp) DB when this
   * container never saw it. No-op on persistent DBs (a deleted profile must
   * stay deleted) and never hijacks an id owned by another user.
   */
  restoreProfileSnapshot(raw: unknown) {
    const snapshot = sanitizeProfileSnapshot(raw);
    if (!snapshot || !isEphemeralDb()) return null;
    const existing = this.findProfile(snapshot.id);
    if (existing) return existing;
    const takenByOther = this.db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, snapshot.id))
      .get();
    if (takenByOther) return null;
    this.db
      .insert(profiles)
      .values({ ...snapshot, userId: this.ctx.userId, isActive: 1 })
      .onConflictDoNothing()
      .run();
    return this.findProfile(snapshot.id) ?? null;
  }

  /** getProfile, but self-healing on ephemeral DBs via token/client snapshot. */
  ensureProfile(profileId: string, snapshot?: unknown) {
    const existing = this.findProfile(profileId);
    if (existing) return existing;
    const restored =
      this.restoreProfileSnapshot(snapshot) ??
      (this.ctx.profileSnapshot?.id === profileId
        ? this.restoreProfileSnapshot(this.ctx.profileSnapshot)
        : null);
    if (restored && restored.id === profileId) return restored;
    throw new AuthorizationError(
      "الملف الشخصي غير موجود أو لا تملك صلاحية الوصول إليه",
      404
    );
  }

  listProfiles() {
    let rows = this.db
      .select()
      .from(profiles)
      .where(eq(profiles.userId, this.ctx.userId))
      .orderBy(desc(profiles.isActive), desc(profiles.updatedAt))
      .all();
    if (rows.length === 0 && this.ctx.profileSnapshot) {
      // Fresh container: don't report "no profile" for a signed-in user
      // whose active profile is in the signed token.
      const restored = this.restoreProfileSnapshot(this.ctx.profileSnapshot);
      if (restored) rows = [restored];
    }
    return rows;
  }

  getProfile(profileId: string) {
    return this.ensureProfile(profileId);
  }

  getActiveProfile() {
    const all = this.listProfiles();
    return all.find((p) => p.isActive === 1) ?? all[0] ?? null;
  }

  createProfile(input: {
    name: string;
    creatorType?: string;
    niche: string;
    subNiche?: string;
    targetAudience: string;
    country?: string;
    dialect?: "egyptian_arabic" | "msa" | "english";
    goal?: "reach" | "followers" | "sales" | "authority" | "fun";
    platforms?: string[];
    cameraMode?: "on_camera" | "faceless" | "both";
    availablePeoplePlaces?: string;
    equipment?: string;
    timePerVideo?: string;
    budget?: string;
    tone?: string;
    forbiddenTopics?: string[];
    allowPoliticsReligion?: boolean;
    referenceLinks?: string[];
    onboardingCompleted?: boolean;
    setActive?: boolean;
  }) {
    const now = Date.now();
    const id = crypto.randomUUID();
    if (input.setActive !== false) {
      this.db
        .update(profiles)
        .set({ isActive: 0, updatedAt: now })
        .where(eq(profiles.userId, this.ctx.userId))
        .run();
    }

    this.db
      .insert(profiles)
      .values({
        id,
        userId: this.ctx.userId,
        name: input.name,
        creatorType: input.creatorType ?? "صانع محتوى فردي",
        niche: input.niche,
        subNiche: input.subNiche ?? "",
        targetAudience: input.targetAudience,
        country: input.country ?? "EG",
        dialect: input.dialect ?? "egyptian_arabic",
        goal: input.goal ?? "reach",
        platformsJson: JSON.stringify(
          input.platforms ?? ["tiktok", "instagram_reels", "youtube_shorts"]
        ),
        cameraMode: input.cameraMode ?? "on_camera",
        availablePeoplePlaces: input.availablePeoplePlaces ?? "البيت / المكتب",
        equipment: input.equipment ?? "موبايل وإضاءة طبيعية",
        timePerVideo: input.timePerVideo ?? "30-60 دقيقة",
        budget: input.budget ?? "مجاني / بدون ميزانية",
        tone: input.tone ?? "طبيعي وعملي وقريب من الناس",
        forbiddenTopicsJson: JSON.stringify(input.forbiddenTopics ?? []),
        allowPoliticsReligion: input.allowPoliticsReligion ? 1 : 0,
        referenceLinksJson: JSON.stringify(input.referenceLinks ?? []),
        onboardingCompleted: input.onboardingCompleted ? 1 : 0,
        isActive: input.setActive === false ? 0 : 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    return this.getProfile(id);
  }

  updateProfile(
    profileId: string,
    patch: Partial<{
      name: string;
      creatorType: string;
      niche: string;
      subNiche: string;
      targetAudience: string;
      country: string;
      dialect: "egyptian_arabic" | "msa" | "english";
      goal: "reach" | "followers" | "sales" | "authority" | "fun";
      platforms: string[];
      cameraMode: "on_camera" | "faceless" | "both";
      availablePeoplePlaces: string;
      equipment: string;
      timePerVideo: string;
      budget: string;
      tone: string;
      forbiddenTopics: string[];
      allowPoliticsReligion: boolean;
      referenceLinks: string[];
      onboardingCompleted: boolean;
      isActive: boolean;
    }>,
    snapshot?: unknown
  ) {
    this.ensureProfile(profileId, snapshot); // ownership + ephemeral restore
    const now = Date.now();
    if (patch.isActive) {
      this.db
        .update(profiles)
        .set({ isActive: 0, updatedAt: now })
        .where(eq(profiles.userId, this.ctx.userId))
        .run();
    }

    const updatePayload: Record<string, unknown> = { updatedAt: now };
    if (patch.name !== undefined) updatePayload.name = patch.name;
    if (patch.creatorType !== undefined) updatePayload.creatorType = patch.creatorType;
    if (patch.niche !== undefined) updatePayload.niche = patch.niche;
    if (patch.subNiche !== undefined) updatePayload.subNiche = patch.subNiche;
    if (patch.targetAudience !== undefined) updatePayload.targetAudience = patch.targetAudience;
    if (patch.country !== undefined) updatePayload.country = patch.country;
    if (patch.dialect !== undefined) updatePayload.dialect = patch.dialect;
    if (patch.goal !== undefined) updatePayload.goal = patch.goal;
    if (patch.platforms !== undefined)
      updatePayload.platformsJson = JSON.stringify(patch.platforms);
    if (patch.cameraMode !== undefined) updatePayload.cameraMode = patch.cameraMode;
    if (patch.availablePeoplePlaces !== undefined)
      updatePayload.availablePeoplePlaces = patch.availablePeoplePlaces;
    if (patch.equipment !== undefined) updatePayload.equipment = patch.equipment;
    if (patch.timePerVideo !== undefined) updatePayload.timePerVideo = patch.timePerVideo;
    if (patch.budget !== undefined) updatePayload.budget = patch.budget;
    if (patch.tone !== undefined) updatePayload.tone = patch.tone;
    if (patch.forbiddenTopics !== undefined)
      updatePayload.forbiddenTopicsJson = JSON.stringify(patch.forbiddenTopics);
    if (patch.allowPoliticsReligion !== undefined)
      updatePayload.allowPoliticsReligion = patch.allowPoliticsReligion ? 1 : 0;
    if (patch.referenceLinks !== undefined)
      updatePayload.referenceLinksJson = JSON.stringify(patch.referenceLinks);
    if (patch.onboardingCompleted !== undefined)
      updatePayload.onboardingCompleted = patch.onboardingCompleted ? 1 : 0;
    if (patch.isActive !== undefined) updatePayload.isActive = patch.isActive ? 1 : 0;

    this.db
      .update(profiles)
      .set(updatePayload)
      .where(and(eq(profiles.id, profileId), eq(profiles.userId, this.ctx.userId)))
      .run();

    return this.getProfile(profileId);
  }

  deleteProfile(profileId: string) {
    // No restore here: deleting must work (and stay deleted) even if this
    // container never had the row.
    const existing = this.findProfile(profileId);
    if (!existing && !isEphemeralDb()) {
      throw new AuthorizationError("الملف الشخصي غير موجود أو لا تملك صلاحية الوصول إليه", 404);
    }
    this.db
      .delete(profiles)
      .where(and(eq(profiles.id, profileId), eq(profiles.userId, this.ctx.userId)))
      .run();
  }

  // ---- Ideas & Versions ----
  listIdeas(opts?: { profileId?: string; status?: string; limit?: number }) {
    const conditions = [eq(ideas.userId, this.ctx.userId)];
    if (opts?.profileId) conditions.push(eq(ideas.profileId, opts.profileId));
    if (opts?.status) {
      conditions.push(eq(ideas.status, opts.status as "new" | "saved" | "filmed" | "rejected"));
    }
    return this.db
      .select()
      .from(ideas)
      .where(and(...conditions))
      .orderBy(desc(ideas.createdAt))
      .limit(opts?.limit ?? 50)
      .all();
  }

  getIdea(ideaId: string) {
    const row = this.db
      .select()
      .from(ideas)
      .where(and(eq(ideas.id, ideaId), eq(ideas.userId, this.ctx.userId)))
      .get();
    if (!row) {
      throw new AuthorizationError("الفكرة غير موجودة أو لا تملك صلاحية الوصول إليها", 404);
    }
    return row;
  }

  saveIdeaRecord(record: Omit<typeof ideas.$inferInsert, "userId">) {
    this.getProfile(record.profileId);
    this.db
      .insert(ideas)
      .values({ ...record, userId: this.ctx.userId })
      .run();
    this.db
      .insert(ideaVersions)
      .values({
        id: crypto.randomUUID(),
        ideaId: record.id,
        userId: this.ctx.userId,
        versionNumber: 1,
        snapshotJson: JSON.stringify(record),
        changeNote: "النسخة الأولى",
        createdAt: record.createdAt,
      })
      .run();
    return this.getIdea(record.id);
  }

  updateIdeaStatus(ideaId: string, status: "new" | "saved" | "filmed" | "rejected") {
    this.getIdea(ideaId);
    this.db
      .update(ideas)
      .set({ status, updatedAt: Date.now() })
      .where(and(eq(ideas.id, ideaId), eq(ideas.userId, this.ctx.userId)))
      .run();
    return this.getIdea(ideaId);
  }

  // ---- Feedback ----
  listFeedback(profileId?: string) {
    const conds = [eq(feedback.userId, this.ctx.userId)];
    if (profileId) conds.push(eq(feedback.profileId, profileId));
    return this.db
      .select()
      .from(feedback)
      .where(and(...conds))
      .orderBy(desc(feedback.createdAt))
      .all();
  }

  recordFeedback(input: {
    ideaId: string;
    action: "like" | "reject" | "save" | "filmed";
    rejectReason?: string;
    notes?: string;
  }) {
    const idea = this.getIdea(input.ideaId);
    const now = Date.now();
    const id = crypto.randomUUID();
    this.db
      .insert(feedback)
      .values({
        id,
        userId: this.ctx.userId,
        profileId: idea.profileId,
        ideaId: idea.id,
        action: input.action,
        rejectReason: input.rejectReason ?? null,
        notes: input.notes ?? null,
        createdAt: now,
      })
      .run();

    if (input.action === "save") this.updateIdeaStatus(idea.id, "saved");
    if (input.action === "filmed") this.updateIdeaStatus(idea.id, "filmed");
    if (input.action === "reject") this.updateIdeaStatus(idea.id, "rejected");

    return { id, ideaId: idea.id, action: input.action, createdAt: now };
  }

  // ---- Results ----
  listResults(profileId?: string) {
    const conds = [eq(results.userId, this.ctx.userId)];
    if (profileId) conds.push(eq(results.profileId, profileId));
    return this.db
      .select()
      .from(results)
      .where(and(...conds))
      .orderBy(desc(results.recordedAt))
      .all();
  }

  recordResult(input: {
    ideaId: string;
    platform: "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels";
    views: number;
    avgWatchTimeSec?: number;
    completionRate?: number;
    likes?: number;
    shares?: number;
    saves?: number;
    comments?: number;
    follows?: number;
  }) {
    const idea = this.getIdea(input.ideaId);
    const now = Date.now();
    const id = crypto.randomUUID();
    this.db
      .insert(results)
      .values({
        id,
        userId: this.ctx.userId,
        profileId: idea.profileId,
        ideaId: idea.id,
        platform: input.platform,
        views: input.views,
        avgWatchTimeSec: input.avgWatchTimeSec ?? null,
        completionRate: input.completionRate ?? null,
        likes: input.likes ?? 0,
        shares: input.shares ?? 0,
        saves: input.saves ?? 0,
        comments: input.comments ?? 0,
        follows: input.follows ?? 0,
        recordedAt: now,
      })
      .run();
    this.updateIdeaStatus(idea.id, "filmed");
    return this.db.select().from(results).where(eq(results.id, id)).get()!;
  }

  // ---- Calendar ----
  listCalendarItems(profileId?: string) {
    const conds = [eq(calendarItems.userId, this.ctx.userId)];
    if (profileId) conds.push(eq(calendarItems.profileId, profileId));
    return this.db
      .select()
      .from(calendarItems)
      .where(and(...conds))
      .orderBy(calendarItems.scheduledDate)
      .all();
  }

  createCalendarItem(input: {
    profileId: string;
    ideaId?: string;
    title: string;
    scheduledDate: string;
    platform?: string;
    notes?: string;
    profileSnapshot?: unknown;
  }) {
    this.ensureProfile(input.profileId, input.profileSnapshot);
    if (input.ideaId) this.getIdea(input.ideaId);
    const now = Date.now();
    const id = crypto.randomUUID();
    this.db
      .insert(calendarItems)
      .values({
        id,
        userId: this.ctx.userId,
        profileId: input.profileId,
        ideaId: input.ideaId ?? null,
        title: input.title,
        scheduledDate: input.scheduledDate,
        platform: input.platform ?? null,
        status: "planned",
        notes: input.notes ?? null,
        createdAt: now,
      })
      .run();
    return this.db.select().from(calendarItems).where(eq(calendarItems.id, id)).get()!;
  }

  updateCalendarItemStatus(itemId: string, status: "planned" | "filmed" | "published") {
    const existing = this.db
      .select()
      .from(calendarItems)
      .where(and(eq(calendarItems.id, itemId), eq(calendarItems.userId, this.ctx.userId)))
      .get();
    if (!existing) throw new AuthorizationError("العنصر غير موجود", 404);
    this.db
      .update(calendarItems)
      .set({ status })
      .where(and(eq(calendarItems.id, itemId), eq(calendarItems.userId, this.ctx.userId)))
      .run();
    return this.db.select().from(calendarItems).where(eq(calendarItems.id, itemId)).get()!;
  }

  deleteCalendarItem(itemId: string) {
    const existing = this.db
      .select()
      .from(calendarItems)
      .where(and(eq(calendarItems.id, itemId), eq(calendarItems.userId, this.ctx.userId)))
      .get();
    if (!existing) throw new AuthorizationError("العنصر غير موجود", 404);
    this.db
      .delete(calendarItems)
      .where(and(eq(calendarItems.id, itemId), eq(calendarItems.userId, this.ctx.userId)))
      .run();
  }

  // ---- Generation Jobs ----
  createJob(profileId: string, mode: string, input: unknown, snapshot?: unknown) {
    this.ensureProfile(profileId, snapshot);
    const now = Date.now();
    const id = crypto.randomUUID();
    this.db
      .insert(generationJobs)
      .values({
        id,
        userId: this.ctx.userId,
        profileId,
        mode,
        inputJson: JSON.stringify(input),
        status: "running",
        currentStep: "جاري تحميل ملفك والقواعد المعتمدة...",
        progressPct: 10,
        stepsLogJson: JSON.stringify(["تحميل الملف الشخصي ومعرفة المنصات"]),
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return this.getJob(id);
  }

  getJob(jobId: string) {
    const row = this.db
      .select()
      .from(generationJobs)
      .where(and(eq(generationJobs.id, jobId), eq(generationJobs.userId, this.ctx.userId)))
      .get();
    if (!row) throw new AuthorizationError("المهمة غير موجودة", 404);
    return row;
  }

  updateJobProgress(
    jobId: string,
    patch: Partial<{
      status: "pending" | "running" | "completed" | "failed";
      currentStep: string;
      progressPct: number;
      stepsLog: string[];
      resultIdeaIds: string[];
      explanation: string;
      errorMessage: string;
    }>
  ) {
    this.getJob(jobId);
    const updateData: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.status !== undefined) updateData.status = patch.status;
    if (patch.currentStep !== undefined) updateData.currentStep = patch.currentStep;
    if (patch.progressPct !== undefined) updateData.progressPct = patch.progressPct;
    if (patch.stepsLog !== undefined) updateData.stepsLogJson = JSON.stringify(patch.stepsLog);
    if (patch.resultIdeaIds !== undefined)
      updateData.resultIdeaIdsJson = JSON.stringify(patch.resultIdeaIds);
    if (patch.explanation !== undefined) updateData.explanation = patch.explanation;
    if (patch.errorMessage !== undefined) updateData.errorMessage = patch.errorMessage;
    this.db
      .update(generationJobs)
      .set(updateData)
      .where(and(eq(generationJobs.id, jobId), eq(generationJobs.userId, this.ctx.userId)))
      .run();
  }

  // ---- Video audio analyses (حلّل فيديو) ----
  createVideoAnalysis(input: {
    profileId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    profileSnapshot?: unknown;
  }) {
    this.ensureProfile(input.profileId, input.profileSnapshot);
    const now = Date.now();
    const id = crypto.randomUUID();
    this.db
      .insert(videoAnalyses)
      .values({
        id,
        userId: this.ctx.userId,
        profileId: input.profileId,
        fileName: input.fileName.slice(0, 200),
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        uploadedBytes: 0,
        status: "uploading",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return this.getVideoAnalysis(id);
  }

  getVideoAnalysis(id: string) {
    const row = this.db
      .select()
      .from(videoAnalyses)
      .where(and(eq(videoAnalyses.id, id), eq(videoAnalyses.userId, this.ctx.userId)))
      .get();
    if (!row) throw new AuthorizationError("تحليل الفيديو غير موجود", 404);
    return row;
  }

  updateVideoAnalysis(
    id: string,
    patch: Partial<{
      uploadedBytes: number;
      status: "uploading" | "uploaded" | "analyzing" | "completed" | "failed";
      geminiUploadUrl: string | null;
      geminiFileName: string | null;
      geminiFileUri: string | null;
      analysisJson: string | null;
      modelName: string | null;
      errorMessage: string | null;
    }>
  ) {
    this.getVideoAnalysis(id);
    this.db
      .update(videoAnalyses)
      .set({ ...patch, updatedAt: Date.now() })
      .where(and(eq(videoAnalyses.id, id), eq(videoAnalyses.userId, this.ctx.userId)))
      .run();
    return this.getVideoAnalysis(id);
  }

  listVideoAnalyses(profileId?: string, limit = 30) {
    const conds = [eq(videoAnalyses.userId, this.ctx.userId)];
    if (profileId) conds.push(eq(videoAnalyses.profileId, profileId));
    return this.db
      .select()
      .from(videoAnalyses)
      .where(and(...conds))
      .orderBy(desc(videoAnalyses.createdAt))
      .limit(limit)
      .all();
  }

  // ---- User AI Settings (BYOK Gemini) ----
  getUserAiSettingsPublic() {
    const row = this.db
      .select({
        provider: userAiSettings.provider,
        geminiKeyHint: userAiSettings.geminiKeyHint,
        geminiModel: userAiSettings.geminiModel,
        hasKeyEnc: userAiSettings.geminiApiKeyEnc,
        updatedAt: userAiSettings.updatedAt,
      })
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, this.ctx.userId))
      .get();

    if (!row) {
      return {
        provider: "gemini" as const,
        hasGeminiKey: false,
        geminiKeyHint: null as string | null,
        geminiModel: null as string | null,
        updatedAt: null as number | null,
      };
    }

    return {
      provider: row.provider,
      hasGeminiKey: Boolean(row.hasKeyEnc),
      geminiKeyHint: row.geminiKeyHint,
      geminiModel: row.geminiModel,
      updatedAt: row.updatedAt,
    };
  }

  getUserGeminiConfig(): { apiKey: string; model: string | null } | null {
    const row = this.db
      .select({
        geminiApiKeyEnc: userAiSettings.geminiApiKeyEnc,
        geminiModel: userAiSettings.geminiModel,
      })
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, this.ctx.userId))
      .get();

    if (!row?.geminiApiKeyEnc) return null;
    const decrypted = decryptSecret(row.geminiApiKeyEnc);
    if (!decrypted || !decrypted.trim()) return null;

    return {
      apiKey: decrypted.trim(),
      model: row.geminiModel?.trim() || null,
    };
  }

  saveUserAiSettings(input: {
    geminiApiKey?: string;
    geminiModel?: string | null;
    clearKey?: boolean;
  }) {
    const now = Date.now();
    const existing = this.db
      .select()
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, this.ctx.userId))
      .get();

    let nextKeyEnc = existing?.geminiApiKeyEnc ?? null;
    let nextKeyHint = existing?.geminiKeyHint ?? null;

    if (input.clearKey) {
      nextKeyEnc = null;
      nextKeyHint = null;
    } else if (input.geminiApiKey !== undefined && input.geminiApiKey.trim().length > 0) {
      const trimmed = input.geminiApiKey.trim();
      nextKeyEnc = encryptSecret(trimmed);
      nextKeyHint = maskApiKey(trimmed);
    }

    const nextModel =
      input.geminiModel !== undefined
        ? input.geminiModel?.trim() || null
        : existing?.geminiModel ?? null;

    this.db
      .insert(userAiSettings)
      .values({
        userId: this.ctx.userId,
        provider: "gemini",
        geminiApiKeyEnc: nextKeyEnc,
        geminiKeyHint: nextKeyHint,
        geminiModel: nextModel,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userAiSettings.userId,
        set: {
          provider: "gemini",
          geminiApiKeyEnc: nextKeyEnc,
          geminiKeyHint: nextKeyHint,
          geminiModel: nextModel,
          updatedAt: now,
        },
      })
      .run();

    return this.getUserAiSettingsPublic();
  }

  /** Encrypted key + model, for carrying in the signed session cookie. */
  getUserAiSettingsSnapshot(): { keyEnc: string | null; model: string | null; hint: string | null } {
    const row = this.db
      .select({
        geminiApiKeyEnc: userAiSettings.geminiApiKeyEnc,
        geminiModel: userAiSettings.geminiModel,
        geminiKeyHint: userAiSettings.geminiKeyHint,
      })
      .from(userAiSettings)
      .where(eq(userAiSettings.userId, this.ctx.userId))
      .get();
    return {
      keyEnc: row?.geminiApiKeyEnc ?? null,
      model: row?.geminiModel ?? null,
      hint: row?.geminiKeyHint ?? null,
    };
  }

  deleteUserAiSettings() {
    this.db
      .delete(userAiSettings)
      .where(eq(userAiSettings.userId, this.ctx.userId))
      .run();
    return this.getUserAiSettingsPublic();
  }

  // ---- Privacy: Export & Delete User Data ----
  exportAllUserData() {
    return {
      exportedAt: new Date().toISOString(),
      user: this.getCurrentUser(),
      aiSettings: this.getUserAiSettingsPublic(),
      profiles: this.listProfiles(),
      ideas: this.listIdeas({ limit: 500 }),
      feedback: this.listFeedback(),
      results: this.listResults(),
      calendarItems: this.listCalendarItems(),
    };
  }

  deleteAllUserData() {
    this.db.delete(users).where(eq(users.id, this.ctx.userId)).run();
  }

  // ---- Admin-Only Operations ----
  private assertAdmin() {
    if (this.ctx.role !== "admin") {
      throw new AuthorizationError("هذا الإجراء متاح للمشرفين فقط", 403);
    }
  }

  adminListUsers() {
    this.assertAdmin();
    return this.db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .all();
  }

  adminListAuditLogs(limit = 100) {
    this.assertAdmin();
    return this.db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(limit)
      .all();
  }

  adminGetOverviewStats() {
    this.assertAdmin();
    const userCount =
      this.db.select({ c: sql<number>`count(*)` }).from(users).get()?.c ?? 0;
    const profileCount =
      this.db.select({ c: sql<number>`count(*)` }).from(profiles).get()?.c ?? 0;
    const trendCount =
      this.db.select({ c: sql<number>`count(*)` }).from(trends).get()?.c ?? 0;
    const blockedTrendCount =
      this.db
        .select({ c: sql<number>`count(*)` })
        .from(trends)
        .where(eq(trends.isBlocked, 1))
        .get()?.c ?? 0;
    const reviewTrendCount =
      this.db
        .select({ c: sql<number>`count(*)` })
        .from(trends)
        .where(eq(trends.requiresHumanReview, 1))
        .get()?.c ?? 0;
    const pendingKbCount =
      this.db
        .select({ c: sql<number>`count(*)` })
        .from(knowledgeEntries)
        .where(eq(knowledgeEntries.status, "pending"))
        .get()?.c ?? 0;
    const approvedKbCount =
      this.db
        .select({ c: sql<number>`count(*)` })
        .from(knowledgeEntries)
        .where(eq(knowledgeEntries.status, "approved"))
        .get()?.c ?? 0;
    const ideaCount =
      this.db.select({ c: sql<number>`count(*)` }).from(ideas).get()?.c ?? 0;
    const enabledSourcesCount =
      this.db
        .select({ c: sql<number>`count(*)` })
        .from(sources)
        .where(eq(sources.enabled, 1))
        .get()?.c ?? 0;
    const totalSourcesCount =
      this.db.select({ c: sql<number>`count(*)` }).from(sources).get()?.c ?? 0;
    return {
      userCount,
      profileCount,
      trendCount,
      blockedTrendCount,
      reviewTrendCount,
      pendingKbCount,
      approvedKbCount,
      ideaCount,
      enabledSourcesCount,
      totalSourcesCount,
    };
  }

  adminListTrends(limit = 150) {
    this.assertAdmin();
    return this.db
      .select()
      .from(trends)
      .orderBy(desc(trends.updatedAt), desc(trends.score))
      .limit(limit)
      .all();
  }

  adminCreateManualTrend(input: {
    type: "topic" | "meme" | "sound" | "format" | "hashtag" | "challenge" | "event";
    title: string;
    description: string;
    examples?: string[];
    platforms: string[];
    country?: string;
    language?: string;
    niches?: string[];
    sourceUrl?: string | null;
    memeDetails?: {
      whereUsed: string;
      tone: string;
      jokeStructure: string;
      suitableUse: string;
      badUse: string;
      verificationStatus: "verified" | "unverified";
    } | null;
    requiresHumanReview?: boolean;
  }) {
    this.assertAdmin();
    const now = Date.now();
    const id = `trend-admin-${crypto.randomUUID()}`;
    const cleanTitle = sanitizeUntrustedText(input.title, 200);
    const cleanDesc = sanitizeUntrustedText(input.description, 1500);
    const safety = evaluateContentSafety(`${cleanTitle} ${cleanDesc}`);
    const scored = computeTrendScore({
      firstSeenAt: now,
      lastSeenAt: now,
      observationCount: 1,
      distinctCreators: 2,
      distinctPlatforms: Math.max(1, input.platforms.length),
      distinctSources: 1,
      avgSourceReliability: 0.9,
      nowMs: now,
    });
    const needsReview =
      Boolean(input.requiresHumanReview) || safety.requiresHumanReview;

    this.db
      .insert(trends)
      .values({
        id,
        type: input.type,
        title: cleanTitle,
        normalizedKey: buildCanonicalKey(cleanTitle),
        aliasesJson: "[]",
        description: cleanDesc,
        examplesJson: JSON.stringify(input.examples ?? []),
        platformsJson: JSON.stringify(input.platforms),
        country: input.country ?? "EG",
        language: input.language ?? "ar",
        nichesJson: JSON.stringify(input.niches ?? ["عام"]),
        firstSeenAt: now,
        lastSeenAt: now,
        sourceLinksJson: JSON.stringify([
          {
            sourceId: "admin_manual",
            sourceName: "إضافة يدوية من المشرف",
            url: input.sourceUrl || null,
            collectedAt: new Date(now).toISOString(),
          },
        ]),
        confidence: input.memeDetails?.verificationStatus === "unverified" ? 0.25 : scored.confidence,
        score: scored.totalScore,
        scoreBreakdownJson: JSON.stringify(scored),
        stage: "emerging",
        safetyFlagsJson: JSON.stringify(safety.flags),
        requiresHumanReview: needsReview ? 1 : 0,
        isBlocked: 0,
        dataOrigin: "manual",
        memeDetailsJson: input.memeDetails ? JSON.stringify(input.memeDetails) : null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    this.db
      .insert(trendObservations)
      .values({
        id: crypto.randomUUID(),
        trendId: id,
        sourceId: "admin_manual",
        rawTitle: cleanTitle,
        url: input.sourceUrl || null,
        metricValue: 1,
        metricLabel: "إدخال يدوي من المشرف",
        creatorCount: 2,
        observedAt: now,
        dataOrigin: "manual",
      })
      .run();

    this.adminLogAction("trend_created_manual", "trend", id, {
      type: input.type,
      title: input.title,
      verificationStatus: input.memeDetails?.verificationStatus ?? null,
    });

    return this.db.select().from(trends).where(eq(trends.id, id)).get()!;
  }

  adminDeleteTrend(trendId: string) {
    this.assertAdmin();
    this.db.delete(trends).where(eq(trends.id, trendId)).run();
    this.adminLogAction("trend_deleted", "trend", trendId);
  }

  adminListKnowledgeEntries() {
    this.assertAdmin();
    return this.db
      .select()
      .from(knowledgeEntries)
      .orderBy(desc(knowledgeEntries.updatedAt))
      .all();
  }

  adminCreateKnowledgeEntry(input: {
    platform: "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels" | "all";
    statement: string;
    source: string;
    sourceUrl?: string | null;
    sourceType: "official" | "reputable_analysis" | "community_observation";
    dateVerified?: string;
    confidence: "high" | "medium" | "low";
    status?: "pending" | "approved" | "rejected";
  }) {
    this.assertAdmin();
    const now = Date.now();
    const id = `kb-${crypto.randomUUID()}`;
    const status = input.status ?? "pending";
    this.db
      .insert(knowledgeEntries)
      .values({
        id,
        platform: input.platform,
        statement: input.statement.trim(),
        source: input.source.trim(),
        sourceUrl: input.sourceUrl || null,
        sourceType: input.sourceType,
        dateVerified: input.dateVerified || new Date(now).toISOString().slice(0, 10),
        confidence: input.confidence,
        status,
        reviewedBy: status === "pending" ? null : this.ctx.userId,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    this.adminLogAction("knowledge_created", "knowledge_entry", id, {
      platform: input.platform,
      status,
    });
    return this.db
      .select()
      .from(knowledgeEntries)
      .where(eq(knowledgeEntries.id, id))
      .get()!;
  }

  adminDeleteKnowledgeEntry(entryId: string) {
    this.assertAdmin();
    this.db.delete(knowledgeEntries).where(eq(knowledgeEntries.id, entryId)).run();
    this.adminLogAction("knowledge_deleted", "knowledge_entry", entryId);
  }

  adminListPlatformRules() {
    this.assertAdmin();
    return this.db.select().from(platformRules).all();
  }

  adminListSources() {
    this.assertAdmin();
    return this.db.select().from(sources).all();
  }

  adminGetSettingsMap(): Record<string, string> {
    this.assertAdmin();
    const rows = this.db.select().from(appSettings).all();
    const out: Record<string, string> = {};
    for (const r of rows) out[r.key] = r.value;
    return out;
  }

  adminGetUserStats() {
    this.assertAdmin();
    const allUsers = this.adminListUsers();
    return allUsers.map((u) => {
      const profilesCount =
        this.db
          .select({ c: sql<number>`count(*)` })
          .from(profiles)
          .where(eq(profiles.userId, u.id))
          .get()?.c ?? 0;
      const ideasCount =
        this.db
          .select({ c: sql<number>`count(*)` })
          .from(ideas)
          .where(eq(ideas.userId, u.id))
          .get()?.c ?? 0;
      return { ...u, profilesCount, ideasCount };
    });
  }

  adminLogAction(action: string, targetType: string, targetId?: string, metadata?: unknown) {
    this.assertAdmin();
    this.db
      .insert(auditLogs)
      .values({
        id: crypto.randomUUID(),
        actorUserId: this.ctx.userId,
        action,
        targetType,
        targetId: targetId ?? null,
        metadataJson: metadata ? JSON.stringify(metadata) : null,
        createdAt: Date.now(),
      })
      .run();
  }

  adminReviewKnowledgeEntry(entryId: string, status: "approved" | "rejected") {
    this.assertAdmin();
    this.db
      .update(knowledgeEntries)
      .set({ status, reviewedBy: this.ctx.userId, updatedAt: Date.now() })
      .where(eq(knowledgeEntries.id, entryId))
      .run();
    this.adminLogAction(`knowledge_${status}`, "knowledge_entry", entryId);
  }

  adminUpdatePlatformRule(
    platform: "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels",
    patch: Partial<typeof platformRules.$inferInsert>
  ) {
    this.assertAdmin();
    this.db
      .update(platformRules)
      .set({ ...patch, updatedAt: Date.now() })
      .where(eq(platformRules.platform, platform))
      .run();
    this.adminLogAction("platform_rule_updated", "platform_rule", platform, patch);
  }

  adminSetTrendModeration(
    trendId: string,
    patch: {
      isBlocked?: boolean;
      requiresHumanReview?: boolean;
      stage?: "emerging" | "rising" | "peak" | "fading" | "expired";
      memeDetailsJson?: string;
    }
  ) {
    this.assertAdmin();
    const update: Record<string, unknown> = { updatedAt: Date.now() };
    if (patch.isBlocked !== undefined) update.isBlocked = patch.isBlocked ? 1 : 0;
    if (patch.requiresHumanReview !== undefined)
      update.requiresHumanReview = patch.requiresHumanReview ? 1 : 0;
    if (patch.stage !== undefined) update.stage = patch.stage;
    if (patch.memeDetailsJson !== undefined) update.memeDetailsJson = patch.memeDetailsJson;

    this.db.update(trends).set(update).where(eq(trends.id, trendId)).run();
    this.adminLogAction("trend_moderated", "trend", trendId, patch);
  }

  adminToggleSource(sourceId: string, enabled: boolean) {
    this.assertAdmin();
    this.db
      .update(sources)
      .set({ enabled: enabled ? 1 : 0, lastStatus: enabled ? "never" : "disabled" })
      .where(eq(sources.id, sourceId))
      .run();
    this.adminLogAction("source_toggled", "source", sourceId, { enabled });
  }

  adminGetUsageSummary() {
    this.assertAdmin();
    return this.db
      .select()
      .from(usageRecords)
      .orderBy(desc(usageRecords.createdAt))
      .limit(200)
      .all();
  }

  adminGetSourceRuns() {
    this.assertAdmin();
    return this.db
      .select()
      .from(sourceRuns)
      .orderBy(desc(sourceRuns.startedAt))
      .limit(100)
      .all();
  }

  adminSetSetting(key: string, value: string) {
    this.assertAdmin();
    const now = Date.now();
    this.db
      .insert(appSettings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: now },
      })
      .run();
    this.adminLogAction("setting_updated", "app_setting", key, { value });
  }

  adminGetTrendObservations(trendId: string) {
    this.assertAdmin();
    return this.db
      .select()
      .from(trendObservations)
      .where(eq(trendObservations.trendId, trendId))
      .orderBy(desc(trendObservations.observedAt))
      .all();
  }
}
