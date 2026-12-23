export const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  theme TEXT NOT NULL DEFAULT 'system',
  ui_language TEXT NOT NULL DEFAULT 'ar',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  creator_type TEXT NOT NULL DEFAULT 'صانع محتوى فردي',
  niche TEXT NOT NULL,
  sub_niche TEXT DEFAULT '',
  target_audience TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'EG',
  dialect TEXT NOT NULL DEFAULT 'egyptian_arabic',
  goal TEXT NOT NULL DEFAULT 'reach',
  platforms_json TEXT NOT NULL DEFAULT '["tiktok","instagram_reels","youtube_shorts"]',
  camera_mode TEXT NOT NULL DEFAULT 'on_camera',
  available_people_places TEXT DEFAULT 'البيت / المكتب',
  equipment TEXT DEFAULT 'موبايل وإضاءة طبيعية',
  time_per_video TEXT DEFAULT '30-60 دقيقة',
  budget TEXT DEFAULT 'مجاني / بدون ميزانية',
  tone TEXT DEFAULT 'طبيعي وعملي وقريب من الناس',
  forbidden_topics_json TEXT NOT NULL DEFAULT '[]',
  allow_politics_religion INTEGER NOT NULL DEFAULT 0,
  reference_links_json TEXT NOT NULL DEFAULT '[]',
  onboarding_completed INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_profiles_user ON profiles(user_id);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  requires_key INTEGER NOT NULL DEFAULT 0,
  key_env_var TEXT,
  cost_per_run_usd REAL NOT NULL DEFAULT 0,
  rate_limit_per_hour INTEGER NOT NULL DEFAULT 10,
  reliability_weight REAL NOT NULL DEFAULT 0.8,
  tos_warning TEXT,
  last_run_at INTEGER,
  last_status TEXT NOT NULL DEFAULT 'never',
  last_error TEXT,
  config_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS source_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  items_fetched INTEGER NOT NULL DEFAULT 0,
  items_created INTEGER NOT NULL DEFAULT 0,
  items_merged INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_source_runs_source ON source_runs(source_id, started_at DESC);

CREATE TABLE IF NOT EXISTS trends (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  normalized_key TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL,
  examples_json TEXT NOT NULL DEFAULT '[]',
  platforms_json TEXT NOT NULL DEFAULT '[]',
  country TEXT NOT NULL DEFAULT 'EG',
  language TEXT NOT NULL DEFAULT 'ar',
  niches_json TEXT NOT NULL DEFAULT '[]',
  first_seen_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  source_links_json TEXT NOT NULL DEFAULT '[]',
  confidence REAL NOT NULL DEFAULT 0.5,
  score REAL NOT NULL DEFAULT 0,
  score_breakdown_json TEXT NOT NULL DEFAULT '{}',
  stage TEXT NOT NULL DEFAULT 'emerging',
  safety_flags_json TEXT NOT NULL DEFAULT '[]',
  requires_human_review INTEGER NOT NULL DEFAULT 0,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  data_origin TEXT NOT NULL DEFAULT 'real',
  meme_details_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trends_stage_score ON trends(stage, score DESC);
CREATE INDEX IF NOT EXISTS idx_trends_norm_key ON trends(normalized_key);

CREATE TABLE IF NOT EXISTS trend_observations (
  id TEXT PRIMARY KEY,
  trend_id TEXT NOT NULL REFERENCES trends(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  raw_title TEXT NOT NULL,
  url TEXT,
  metric_value REAL,
  metric_label TEXT,
  creator_count INTEGER NOT NULL DEFAULT 1,
  observed_at INTEGER NOT NULL,
  data_origin TEXT NOT NULL DEFAULT 'real'
);
CREATE INDEX IF NOT EXISTS idx_observations_trend ON trend_observations(trend_id, observed_at DESC);

CREATE TABLE IF NOT EXISTS platform_rules (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL UNIQUE,
  display_name_ar TEXT NOT NULL,
  display_name_en TEXT NOT NULL,
  suggested_length_sec TEXT NOT NULL,
  max_hashtags INTEGER NOT NULL,
  caption_guidance TEXT NOT NULL,
  sound_guidance TEXT NOT NULL,
  watermark_warning TEXT NOT NULL,
  business_audio_warning TEXT NOT NULL,
  title_required INTEGER NOT NULL DEFAULT 0,
  cover_text_guidance TEXT NOT NULL,
  posting_notes TEXT NOT NULL,
  source TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS knowledge_entries (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  statement TEXT NOT NULL,
  source TEXT NOT NULL,
  source_url TEXT,
  source_type TEXT NOT NULL,
  date_verified TEXT NOT NULL,
  confidence TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_knowledge_status ON knowledge_entries(status, platform);

CREATE TABLE IF NOT EXISTS ideas (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  trend_id TEXT REFERENCES trends(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  one_sentence_concept TEXT NOT NULL,
  target_viewer TEXT NOT NULL,
  trend_citation_json TEXT,
  hooks_json TEXT NOT NULL,
  shot_list_json TEXT NOT NULL,
  spoken_script TEXT NOT NULL,
  on_screen_text_json TEXT NOT NULL,
  camera_and_editing TEXT NOT NULL,
  sound_guidance TEXT NOT NULL,
  ending_and_cta TEXT NOT NULL,
  platform_adaptations_json TEXT NOT NULL,
  why_it_may_work TEXT NOT NULL,
  what_could_make_it_fail TEXT NOT NULL,
  effort_level TEXT NOT NULL,
  urgency_window TEXT NOT NULL,
  fallback_version TEXT NOT NULL,
  rubric_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  data_origin TEXT NOT NULL DEFAULT 'mock_ai',
  provider_name TEXT NOT NULL,
  model_name TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ideas_user_profile ON ideas(user_id, profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS idea_versions (
  id TEXT PRIMARY KEY,
  idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL,
  change_note TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  reject_reason TEXT,
  notes TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_feedback_user_profile ON feedback(user_id, profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS results (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  idea_id TEXT NOT NULL REFERENCES ideas(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  avg_watch_time_sec REAL,
  completion_rate REAL,
  likes INTEGER NOT NULL DEFAULT 0,
  shares INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  follows INTEGER NOT NULL DEFAULT 0,
  recorded_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_results_user_profile ON results(user_id, profile_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS calendar_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  idea_id TEXT REFERENCES ideas(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  scheduled_date TEXT NOT NULL,
  platform TEXT,
  status TEXT NOT NULL DEFAULT 'planned',
  notes TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_calendar_user_date ON calendar_items(user_id, scheduled_date);

CREATE TABLE IF NOT EXISTS usage_records (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  profile_id TEXT,
  operation TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  tier TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 1,
  error_message TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_usage_created ON usage_records(created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  input_json TEXT NOT NULL,
  status TEXT NOT NULL,
  current_step TEXT,
  progress_pct INTEGER NOT NULL DEFAULT 0,
  steps_log_json TEXT NOT NULL DEFAULT '[]',
  result_idea_ids_json TEXT NOT NULL DEFAULT '[]',
  explanation TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON generation_jobs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_ai_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'gemini',
  gemini_api_key_enc TEXT,
  gemini_key_hint TEXT,
  gemini_model TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS video_analyses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  uploaded_bytes INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'uploading',
  gemini_upload_url TEXT,
  gemini_file_name TEXT,
  gemini_file_uri TEXT,
  analysis_json TEXT,
  model_name TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_video_analyses_user_profile ON video_analyses(user_id, profile_id, created_at DESC);
`;

/** Columns added after first release; applied idempotently on open. */
export const ADD_COLUMN_SQL: Array<{ table: string; column: string; ddl: string }> = [
  { table: "ideas", column: "audio_plan_json", ddl: "ALTER TABLE ideas ADD COLUMN audio_plan_json TEXT" },
];
