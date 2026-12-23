# PLAN.md — Trend-Aware Video Idea Engine ("فكرة تريند" / TrendShot)

## 1. Product Goal
Build a mobile-first, Arabic-first (RTL, Egyptian Arabic default, with MSA & English options) web application and installable PWA that tells short-form video creators **what video to make next, why, and exactly how to shoot it** across TikTok, Instagram Reels, YouTube Shorts, and Facebook Reels using one master 9:16 concept + platform-specific adaptations.

---

## 2. Technical Architecture & Stack Rationale

### Stack Choice
- **Framework:** **Next.js 15 (App Router, TypeScript)** with React 19 and Tailwind CSS v4.
  - *Why:* Single codebase for UI, SSR, API routes, SSE progress streaming, and PWA assets; mainstream, strongly typed, and runs with one command (`npm run dev` / `npm start`).
- **Database & ORM:** **Drizzle ORM + SQLite (`better-sqlite3` in WAL mode)** (with documented drop-in migration path to managed PostgreSQL / Supabase).
  - *Why we changed from Postgres in local runtime:* Neither a PostgreSQL server daemon (`postgres`) nor Docker is installed in this sandbox environment, whereas SQLite 3.45.1 and Node 24 are available locally and allow zero-config, single-command execution (`npm start`) at $0 database cost.
  - *How DB-level authorization is preserved:* All database reads/writes pass through a single typed Repository Access Layer (`src/db/scoped.ts`) requiring an authenticated `AuthContext` (`userId`, `role`) on every user-owned query/mutation, enforced independently of UI routes and verified by automated authorization tests. A production PostgreSQL RLS migration script (`drizzle/postgres-rls.sql`) is also provided for managed Postgres deployment.
- **Authentication:** Email + password with Node `crypto.scryptSync` (per-user random salt, timing-safe verification) and HMAC-SHA256 signed `HttpOnly`, `SameSite=Lax` session cookies. Zero third-party auth vendor lock-in.
- **Validation:** **Zod** schemas for all API payloads, AI structured outputs, and trend normalization.
- **Testing:**
  - **Vitest** for unit tests (scoring, Arabic/English/Franco-Arabic deduplication, lifecycle stages, safety filters, AI cost guardrails), integration tests (source plugins with recorded HTTP fixtures), and DB authorization isolation tests.
  - **Playwright** (`playwright-core` + `/opt/meta-chromium/chrome`) for end-to-end tests at mobile phone viewport (`390x844`): signup, onboarding, idea generation, filming mode, feedback, and admin flows.
- **Background Scheduling:** In-process configurable scheduler (`src/jobs/scheduler.ts`) with lock guard + HTTP cron endpoint (`POST /api/cron/collect`) protected by `CRON_SECRET` / admin session.

---

## 3. Core Architecture Modules

1. **Trend Engine (`src/trends/`)**
   - **Plug-in Interface (`TrendSourcePlugin`):** `fetch()`, `normalize()`, `healthCheck()`, `rateLimit`, `costPerRun`. Each plugin runs inside an isolated `try/catch` + timeout boundary.
   - **Free/Official Sources (Active by default, real live data):**
     1. `google_trends_rss`: Google Trends Daily RSS (`https://trends.google.com/trending/rss?geo=EG`, configurable country).
     2. `google_news_rss`: Google News Arabic RSS (`https://news.google.com/rss?hl=ar&gl=EG&ceid=EG:ar`).
     3. `wikimedia_pageviews`: Wikimedia REST API (`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/ar.wikipedia.org/all-access/...`).
     4. `youtube_public`: YouTube public channel RSS (`feeds/videos.xml`) + free `youtube.com/oembed` for creator outlier detection and pasted-link analysis.
   - **Key-gated Official Sources (Graceful fallback / optional):**
     5. `youtube_data_api`: Official YouTube Data API v3 (`videos.list?chart=mostPopular&regionCode=EG`, 1 quota unit/call). Disabled cleanly if `YOUTUBE_API_KEY` is absent; shows clear status in Admin.
   - **Manual & User-Pasted Signals:**
     6. `user_pasted_link`: Legal oEmbed metadata extraction (YouTube / TikTok oEmbed) from user-pasted FYP links.
     7. `admin_manual`: Admin-curated trends and Egyptian/Arab meme breakdowns.
   - **Optional Paid 3rd-Party Plugin (Off by default):**
     8. `paid_social_provider`: Documented stub for third-party TikTok/Instagram scrapers/aggregators (Apify/RapidAPI), switched **OFF** by default with explicit price & ToS risk warning.
   - **Deduplication (`dedup.ts`):** Normalizes Arabic (alef/hamza, teh marbuta, alef maksura, tatweel, diacritics), English, and Franco-Arabic (`3->ع`, `7->ح`, `2->أ`, `5->خ`, `8->ق`, `9->ص`, `6->ط`), plus Jaccard/Dice token overlap to merge cross-script duplicates.
   - **Scoring & Lifecycle (`scoring.ts`):** Transparent weighted score (growth speed 25%, freshness 25%, creator spread 20%, platform spread 15%, source reliability 15%) + stage classification (`emerging`, `rising`, `peak`, `fading`, `expired`).
   - **Safety & Sanitization (`safety.ts`):** Strips prompt-injection directives from untrusted external text; flags dangerous challenges, harassment, non-consensual filming, child exploitation, hate, misinformation, tragedy exploitation; flags political/religious topics for human review and excludes them unless user opted in.

2. **Algorithm Knowledge Base & Platform Rules (`src/knowledge/`)**
   - `platform_rules`: Editable table for TikTok, Instagram Reels, YouTube Shorts, Facebook Reels (recommended length, hashtag guidance, watermark penalty warning, business audio licensing warning, caption limits, `source`, `last_verified`).
   - `knowledge_entries`: Verified algorithm facts seeded from official creator documentation, tagged with `source`, `source_type`, `date_verified`, `confidence`, and `status` (`approved` | `pending` | `rejected`). Scheduled check proposes new `pending` entries; idea engine reads `approved` only.

3. **AI Model Layer (`src/ai/`)**
   - Unified `AIProvider` interface supporting `gemini`, `openai`, `anthropic`, and a clearly labelled `mock` fallback (`Rule-based Egyptian Creator Studio Mock`) when no API key is configured.
   - Two tiers: `fast` (classification, deduplication assist, initial critique) and `strong` (idea synthesis, script writing, improvement).
   - Versioned prompt files (`src/ai/prompts/v1/*.ts`).
   - Multi-step pipeline (`src/ai/pipeline.ts`):
     1. Load profile + approved knowledge + approved platform rules + past feedback/results.
     2. Filter candidate trends (exclude `expired`, exclude `unverified` memes, filter safety/political/religious).
     3. Generate >= 3x candidate concepts.
     4. Dual critique pass (Strict Marketer + Bored Scroller).
     5. Reject weak/generic/unfilmable/forced-trend/unsafe candidates.
     6. Refine & rank survivors with rubric scores (judgement, never prediction).
     7. Validate JSON against Zod + verify every cited `trendId` exists in DB; retry once on validation error.
   - Token, cost, latency, and prompt version logged to `usage_records`. Daily and monthly USD spending caps enforced before every AI call.

4. **Frontend UI (`src/app/`)**
   - Arabic-first RTL (`dir="rtl"`, `lang="ar"`), mobile-first bottom navigation + responsive desktop sidebar, light & dark modes, proper `<bdi dir="auto">` isolation for mixed Arabic/English/Franco text.
   - Installable PWA (`manifest.webmanifest`, `sw.js`, SVG/PNG icons).

---

## 4. Phased Build Plan & Acceptance Criteria

- **Phase 1: Core Foundation, Auth, Onboarding, Manual Trends & Idea Engine**
  - Setup Next.js, Tailwind, Drizzle + SQLite schema & migrations, auth, scoped DB repository, seeded platform rules & verified algorithm knowledge, onboarding wizard, manual trends & memes, multi-stage AI idea engine (with clearly labelled Mock AI when key absent), Home + Idea Details + Onboarding + Settings screens.
  - *Acceptance:* New user signs up, completes onboarding, and receives complete, dialect-natural, filmable ideas on a phone viewport (390x844), passing unit + auth + E2E tests.
- **Phase 2: Automatic Trend Sources, Scoring, Lifecycle & Trends Explorer**
  - Implement plug-in system + live free sources (`google_trends_rss`, `google_news_rss`, `wikimedia_pageviews`, `youtube_public` + optional `youtube_data_api`), Arabic/English/Franco deduplication, transparent scoring & lifecycle, safety/untrusted-data sanitization, background collection scheduler, Trends Explorer screen with filters & "Ride this trend" mode.
  - *Acceptance:* Every real trend displays real source, link, collection date, confidence, and score breakdown; integration tests with recorded fixtures pass; Phase 1+2 tests green.
- **Phase 3: Feedback, Results, Content Calendar, "I Have an Idea" & Filming Mode**
  - Full Idea Modes ("Improve my idea", "I pasted a link" via oEmbed, "Content week" 7-day planner), Filming Mode (one shot at a time with timer & teleprompter), Feedback (like/reject with reason/save/mark filmed), Results entry + sample-size-gated insights (`n >= 5`), Saved/Filmed & Calendar & Results screens.
  - *Acceptance:* E2E flows for filming mode, feedback, results insights threshold, and calendar scheduling pass.
- **Phase 4: Admin Area, Knowledge Base Workflow, Cost Guardrails & 20-Profile Eval Set**
  - Admin dashboard: Trends & Memes moderation/verification, Sources health & guarded manual refresh, Knowledge Base approval queue + refresh check, Platform Rules editor, Users & Audit Logs, Daily/Monthly AI Cost Caps & Usage telemetry. Build 20-profile evaluation suite (`evals/`) checking specificity, Egyptian/MSA/English dialect, zero invented trends, and filmability.
  - *Acceptance:* Admin workflows, spending cap block test, and 20-profile eval suite pass.
- **Phase 5: Security Review, Polish, Installable PWA & Final Deliverables**
  - Security audit (XSS, prompt injection, auth isolation, rate limiting, secret hygiene), mobile visual walkthrough across all screens at `390x844`, PWA manifest + service worker + offline fallback, `README.md`, `SETUP.md` (simple Egyptian Arabic), final Arabic report.
  - *Acceptance:* All unit, integration, auth, E2E, and production build checks pass cleanly; app starts with one documented command.

---

## 5. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| No live TikTok/Instagram official FYP API | Cannot directly read personal FYPs | Transparently approximate using public search/news/Wikipedia/YouTube signals + user-pasted links + admin meme curation; never claim to read personal FYPs. |
| AI API keys absent in environment | Live LLM generation unavailable out of box | Provide a clearly labelled, deterministic Mock Studio Engine so all workflows work end-to-end, and document real OpenAI/Gemini/Anthropic setup in `SETUP.md`. |
| Prompt injection via scraped/RSS text | Malicious instructions inside trend titles/news | Strip control/instruction patterns, treat all external content as untrusted `<external_data>`, HTML-escape UI output, enforce strict Zod + DB trend-ID cross-check. |
| Misunderstood Egyptian/Arab memes | Cringe or offensive video ideas | Dedicated `meme_status = verified | unverified` field; engine strictly skips `unverified` memes. |
| Uncontrolled AI spend | Unexpected API bills | Two-tier model routing, response caching, strict daily & monthly USD spending caps in DB. |

---

## 6. Estimated Monthly Running Cost (1 Active Creator to Small Team ~50 Users)

| Component | Free / Hobby Tier | Production Small Scale (~50 users) | Notes |
| :--- | :--- | :--- | :--- |
| **App Hosting (VPS / Railway / Fly.io)** | $0 – $5 / mo | $5 – $12 / mo | Single Node.js process + persistent SQLite volume (or Vercel + managed Postgres ~$0–$20). |
| **Database** | $0 (local SQLite) | $0 (SQLite) or $0–$25 (Supabase/Neon Postgres) | SQLite needs zero external DB cost. |
| **Trend Data Sources** | $0 | $0 | Google Trends RSS, Google News RSS, Wikimedia REST API, YouTube oEmbed & Data API v3 (free 10,000 units/day quota). |
| **AI Model Calls (Gemini Flash / GPT-4o-mini / Claude Haiku for fast tier + Pro/Sonnet/GPT-4o for strong tier)** | ~$0.50 – $2 / mo | ~$5 – $18 / mo | ~15k tokens per idea generation run (~$0.01–$0.04/run depending on provider); trend collection runs once globally, not per user. |
| **Total Estimated Monthly Cost** | **~$1 – $7 / mo** | **~$10 – $35 / mo** | Protected by configurable daily & monthly hard caps. |
