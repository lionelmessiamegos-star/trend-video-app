import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  role: text("role", { enum: ["user", "admin"] }).notNull().default("user"),
  theme: text("theme", { enum: ["light", "dark", "system"] }).notNull().default("system"),
  uiLanguage: text("ui_language", { enum: ["ar", "en"] }).notNull().default("ar"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const profiles = sqliteTable("profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  creatorType: text("creator_type").notNull().default("صانع محتوى فردي"),
  niche: text("niche").notNull(),
  subNiche: text("sub_niche").default(""),
  targetAudience: text("target_audience").notNull(),
  country: text("country").notNull().default("EG"),
  dialect: text("dialect", { enum: ["egyptian_arabic", "msa", "english"] })
    .notNull()
    .default("egyptian_arabic"),
  goal: text("goal", { enum: ["reach", "followers", "sales", "authority", "fun"] })
    .notNull()
    .default("reach"),
  platformsJson: text("platforms_json").notNull().default('["tiktok","instagram_reels","youtube_shorts"]'),
  cameraMode: text("camera_mode", { enum: ["on_camera", "faceless", "both"] })
    .notNull()
    .default("on_camera"),
  availablePeoplePlaces: text("available_people_places").default("البيت / المكتب"),
  equipment: text("equipment").default("موبايل وإضاءة طبيعية"),
  timePerVideo: text("time_per_video").default("30-60 دقيقة"),
  budget: text("budget").default("مجاني / بدون ميزانية"),
  tone: text("tone").default("طبيعي وعملي وقريب من الناس"),
  forbiddenTopicsJson: text("forbidden_topics_json").notNull().default("[]"),
  allowPoliticsReligion: integer("allow_politics_religion").notNull().default(0),
  referenceLinksJson: text("reference_links_json").notNull().default("[]"),
  onboardingCompleted: integer("onboarding_completed").notNull().default(0),
  isActive: integer("is_active").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const sources = sqliteTable("sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["rss", "rest_api", "oembed", "manual", "paid_optional"] }).notNull(),
  enabled: integer("enabled").notNull().default(1),
  requiresKey: integer("requires_key").notNull().default(0),
  keyEnvVar: text("key_env_var"),
  costPerRunUsd: real("cost_per_run_usd").notNull().default(0),
  rateLimitPerHour: integer("rate_limit_per_hour").notNull().default(10),
  reliabilityWeight: real("reliability_weight").notNull().default(0.8),
  tosWarning: text("tos_warning"),
  lastRunAt: integer("last_run_at"),
  lastStatus: text("last_status", { enum: ["ok", "degraded", "error", "disabled", "never"] })
    .notNull()
    .default("never"),
  lastError: text("last_error"),
  configJson: text("config_json").notNull().default("{}"),
});

export const sourceRuns = sqliteTable("source_runs", {
  id: text("id").primaryKey(),
  sourceId: text("source_id")
    .notNull()
    .references(() => sources.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["running", "success", "error", "skipped"] }).notNull(),
  itemsFetched: integer("items_fetched").notNull().default(0),
  itemsCreated: integer("items_created").notNull().default(0),
  itemsMerged: integer("items_merged").notNull().default(0),
  costUsd: real("cost_usd").notNull().default(0),
  durationMs: integer("duration_ms").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
});

export const trends = sqliteTable("trends", {
  id: text("id").primaryKey(),
  type: text("type", {
    enum: ["topic", "meme", "sound", "format", "hashtag", "challenge", "event"],
  }).notNull(),
  title: text("title").notNull(),
  normalizedKey: text("normalized_key").notNull(),
  aliasesJson: text("aliases_json").notNull().default("[]"),
  description: text("description").notNull(),
  examplesJson: text("examples_json").notNull().default("[]"),
  platformsJson: text("platforms_json").notNull().default("[]"),
  country: text("country").notNull().default("EG"),
  language: text("language").notNull().default("ar"),
  nichesJson: text("niches_json").notNull().default("[]"),
  firstSeenAt: integer("first_seen_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  sourceLinksJson: text("source_links_json").notNull().default("[]"),
  confidence: real("confidence").notNull().default(0.5),
  score: real("score").notNull().default(0),
  scoreBreakdownJson: text("score_breakdown_json").notNull().default("{}"),
  stage: text("stage", {
    enum: ["emerging", "rising", "peak", "fading", "expired"],
  })
    .notNull()
    .default("emerging"),
  safetyFlagsJson: text("safety_flags_json").notNull().default("[]"),
  requiresHumanReview: integer("requires_human_review").notNull().default(0),
  isBlocked: integer("is_blocked").notNull().default(0),
  dataOrigin: text("data_origin", { enum: ["real", "manual", "mock"] })
    .notNull()
    .default("real"),
  memeDetailsJson: text("meme_details_json"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const trendObservations = sqliteTable("trend_observations", {
  id: text("id").primaryKey(),
  trendId: text("trend_id")
    .notNull()
    .references(() => trends.id, { onDelete: "cascade" }),
  sourceId: text("source_id")
    .notNull()
    .references(() => sources.id, { onDelete: "cascade" }),
  rawTitle: text("raw_title").notNull(),
  url: text("url"),
  metricValue: real("metric_value"),
  metricLabel: text("metric_label"),
  creatorCount: integer("creator_count").notNull().default(1),
  observedAt: integer("observed_at").notNull(),
  dataOrigin: text("data_origin", { enum: ["real", "manual", "mock"] })
    .notNull()
    .default("real"),
});

export const platformRules = sqliteTable("platform_rules", {
  id: text("id").primaryKey(),
  platform: text("platform", {
    enum: ["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"],
  })
    .notNull()
    .unique(),
  displayNameAr: text("display_name_ar").notNull(),
  displayNameEn: text("display_name_en").notNull(),
  suggestedLengthSec: text("suggested_length_sec").notNull(),
  maxHashtags: integer("max_hashtags").notNull(),
  captionGuidance: text("caption_guidance").notNull(),
  soundGuidance: text("sound_guidance").notNull(),
  watermarkWarning: text("watermark_warning").notNull(),
  businessAudioWarning: text("business_audio_warning").notNull(),
  titleRequired: integer("title_required").notNull().default(0),
  coverTextGuidance: text("cover_text_guidance").notNull(),
  postingNotes: text("posting_notes").notNull(),
  source: text("source").notNull(),
  lastVerifiedAt: text("last_verified_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const knowledgeEntries = sqliteTable("knowledge_entries", {
  id: text("id").primaryKey(),
  platform: text("platform", {
    enum: ["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels", "all"],
  }).notNull(),
  statement: text("statement").notNull(),
  source: text("source").notNull(),
  sourceUrl: text("source_url"),
  sourceType: text("source_type", {
    enum: ["official", "reputable_analysis", "community_observation"],
  }).notNull(),
  dateVerified: text("date_verified").notNull(),
  confidence: text("confidence", { enum: ["high", "medium", "low"] }).notNull(),
  status: text("status", { enum: ["approved", "pending", "rejected"] })
    .notNull()
    .default("pending"),
  reviewedBy: text("reviewed_by"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const ideas = sqliteTable("ideas", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  mode: text("mode", {
    enum: ["suggest", "improve", "ride_trend", "pasted_link", "content_week"],
  }).notNull(),
  trendId: text("trend_id").references(() => trends.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  oneSentenceConcept: text("one_sentence_concept").notNull(),
  targetViewer: text("target_viewer").notNull(),
  trendCitationJson: text("trend_citation_json"),
  hooksJson: text("hooks_json").notNull(),
  shotListJson: text("shot_list_json").notNull(),
  spokenScript: text("spoken_script").notNull(),
  onScreenTextJson: text("on_screen_text_json").notNull(),
  cameraAndEditing: text("camera_and_editing").notNull(),
  soundGuidance: text("sound_guidance").notNull(),
  audioPlanJson: text("audio_plan_json"),
  endingAndCta: text("ending_and_cta").notNull(),
  platformAdaptationsJson: text("platform_adaptations_json").notNull(),
  whyItMayWork: text("why_it_may_work").notNull(),
  whatCouldMakeItFail: text("what_could_make_it_fail").notNull(),
  effortLevel: text("effort_level", { enum: ["low", "medium", "high"] }).notNull(),
  urgencyWindow: text("urgency_window").notNull(),
  fallbackVersion: text("fallback_version").notNull(),
  rubricJson: text("rubric_json").notNull(),
  status: text("status", { enum: ["new", "saved", "filmed", "rejected"] })
    .notNull()
    .default("new"),
  dataOrigin: text("data_origin", { enum: ["real_ai", "mock_ai"] })
    .notNull()
    .default("mock_ai"),
  providerName: text("provider_name").notNull(),
  modelName: text("model_name").notNull(),
  promptVersion: text("prompt_version").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const ideaVersions = sqliteTable("idea_versions", {
  id: text("id").primaryKey(),
  ideaId: text("idea_id")
    .notNull()
    .references(() => ideas.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  versionNumber: integer("version_number").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  changeNote: text("change_note"),
  createdAt: integer("created_at").notNull(),
});

export const feedback = sqliteTable("feedback", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  ideaId: text("idea_id")
    .notNull()
    .references(() => ideas.id, { onDelete: "cascade" }),
  action: text("action", { enum: ["like", "reject", "save", "filmed"] }).notNull(),
  rejectReason: text("reject_reason"),
  notes: text("notes"),
  createdAt: integer("created_at").notNull(),
});

export const results = sqliteTable("results", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  ideaId: text("idea_id")
    .notNull()
    .references(() => ideas.id, { onDelete: "cascade" }),
  platform: text("platform", {
    enum: ["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"],
  }).notNull(),
  views: integer("views").notNull().default(0),
  avgWatchTimeSec: real("avg_watch_time_sec"),
  completionRate: real("completion_rate"),
  likes: integer("likes").notNull().default(0),
  shares: integer("shares").notNull().default(0),
  saves: integer("saves").notNull().default(0),
  comments: integer("comments").notNull().default(0),
  follows: integer("follows").notNull().default(0),
  recordedAt: integer("recorded_at").notNull(),
});

export const calendarItems = sqliteTable("calendar_items", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  ideaId: text("idea_id").references(() => ideas.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  scheduledDate: text("scheduled_date").notNull(),
  platform: text("platform"),
  status: text("status", { enum: ["planned", "filmed", "published"] })
    .notNull()
    .default("planned"),
  notes: text("notes"),
  createdAt: integer("created_at").notNull(),
});

export const usageRecords = sqliteTable("usage_records", {
  id: text("id").primaryKey(),
  userId: text("user_id"),
  profileId: text("profile_id"),
  operation: text("operation").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  tier: text("tier", { enum: ["fast", "strong", "mock"] }).notNull(),
  promptVersion: text("prompt_version").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  costUsd: real("cost_usd").notNull().default(0),
  latencyMs: integer("latency_ms").notNull().default(0),
  success: integer("success").notNull().default(1),
  errorMessage: text("error_message"),
  createdAt: integer("created_at").notNull(),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  actorUserId: text("actor_user_id"),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id"),
  metadataJson: text("metadata_json"),
  createdAt: integer("created_at").notNull(),
});

export const generationJobs = sqliteTable("generation_jobs", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  mode: text("mode").notNull(),
  inputJson: text("input_json").notNull(),
  status: text("status", { enum: ["pending", "running", "completed", "failed"] }).notNull(),
  currentStep: text("current_step"),
  progressPct: integer("progress_pct").notNull().default(0),
  stepsLogJson: text("steps_log_json").notNull().default("[]"),
  resultIdeaIdsJson: text("result_idea_ids_json").notNull().default("[]"),
  explanation: text("explanation"),
  errorMessage: text("error_message"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const userAiSettings = sqliteTable("user_ai_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("gemini"),
  geminiApiKeyEnc: text("gemini_api_key_enc"),
  geminiKeyHint: text("gemini_key_hint"),
  geminiModel: text("gemini_model"),
  updatedAt: integer("updated_at").notNull(),
});

export const videoAnalyses = sqliteTable("video_analyses", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull().default(0),
  uploadedBytes: integer("uploaded_bytes").notNull().default(0),
  status: text("status", {
    enum: ["uploading", "uploaded", "analyzing", "completed", "failed"],
  })
    .notNull()
    .default("uploading"),
  // Internal only: Gemini resumable-upload session URL + file handle.
  // Never returned to the client; the API key never leaves the server.
  geminiUploadUrl: text("gemini_upload_url"),
  geminiFileName: text("gemini_file_name"),
  geminiFileUri: text("gemini_file_uri"),
  analysisJson: text("analysis_json"),
  modelName: text("model_name"),
  errorMessage: text("error_message"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
