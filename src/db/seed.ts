import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, getRawSqlite } from "./index";
import { runMigrations } from "./migrate";
import {
  appSettings,
  knowledgeEntries,
  platformRules,
  profiles,
  sources,
  trendObservations,
  trends,
  users,
} from "./schema";
import { hashPassword } from "@/lib/password";
import { buildCanonicalKey } from "@/trends/dedup";
import { computeTrendScore } from "@/trends/scoring";

const seededSqliteInstances = new WeakMap<object, boolean>();

export function seedDatabase(): void {
  runMigrations();
  const sqlite = getRawSqlite();
  if (seededSqliteInstances.get(sqlite)) return;
  const db = getDb();
  const now = Date.now();
  const todayIso = new Date().toISOString().slice(0, 10);

  // 1. Default App Settings
  const defaultSettings: Array<{ key: string; value: string }> = [
    { key: "ai_daily_limit_usd", value: process.env.AI_DAILY_LIMIT_USD || "2.00" },
    { key: "ai_monthly_limit_usd", value: process.env.AI_MONTHLY_LIMIT_USD || "25.00" },
    {
      key: "trend_collect_interval_minutes",
      value: process.env.TREND_COLLECT_INTERVAL_MINUTES || "180",
    },
    { key: "last_global_collect_at", value: "0" },
  ];
  for (const s of defaultSettings) {
    db.insert(appSettings)
      .values({ key: s.key, value: s.value, updatedAt: now })
      .onConflictDoNothing()
      .run();
  }

  // 2. Platform Rules (editable table; never hard-coded in UI/prompts)
  const rules: Array<typeof platformRules.$inferInsert> = [
    {
      id: "rule-tiktok",
      platform: "tiktok",
      displayNameAr: "تيك توك",
      displayNameEn: "TikTok",
      suggestedLengthSec: "15-45 ثانية (أو 60+ للشرح العميق)",
      maxHashtags: 5,
      captionGuidance:
        "اكتب جملة قصيرة فيها كلمات مفتاحية بيبحث عنها جمهورك لأن تيك توك بيفهرس النص والكلام المنطوق.",
      soundGuidance:
        "استخدم صوت تريند في الخلفية بدرجة منخفضة (5-10%) تحت صوتك، أو صوتك الأصلي الواضح.",
      watermarkWarning:
        "تحذير: لا ترفع الفيديو هنا وعليه علامة مائية من منصة تانية؛ تيك توك يقلل وصول الفيديوهات المنسوخة أو المعاد رفعها بدون إضافة إبداعية.",
      businessAudioWarning:
        "تنبيه لحسابات البيزنس: الأصوات التجارية والموسيقى الرائجة محظورة غالباً على حسابات الأعمال؛ استخدم مكتبة الصوتيات التجارية (Commercial Music Library) أو صوتك الأصلي.",
      titleRequired: 0,
      coverTextGuidance: "عنوان كبير من 3-5 كلمات في منتصف الكادر عشان يظهر واضح في البروفايل والبحث.",
      postingNotes: "رد على أول 3 تعليقات بفيديو قصير أو سؤال يكمل النقاش.",
      source: "TikTok Transparency Center & Creator Academy (verified 2026-12-16)",
      lastVerifiedAt: "2026-12-16",
      updatedAt: now,
    },
    {
      id: "rule-instagram-reels",
      platform: "instagram_reels",
      displayNameAr: "إنستجرام ريلز",
      displayNameEn: "Instagram Reels",
      suggestedLengthSec: "15-35 ثانية (أعلى معدل إرسال DM)",
      maxHashtags: 5,
      captionGuidance:
        "ابدأ الكابشن بجملة تشجع الحفظ أو الإرسال لصاحبك، وخلي الهاشتاجات 3-5 دقيقة فقط بدل الحشو.",
      soundGuidance:
        "الصوت الأصلي أو موسيقى خفيفة من مكتبة إنستجرام؛ لو حساب بيزنس تجنب الأغاني المحمية.",
      watermarkWarning:
        "تحذير هام: إنستجرام يخفض بشكل حاد أي ريل يحمل علامة تيك توك أو أي شعار منصة أخرى. صدّر الفيديو نظيفاً قبل المونتاج.",
      businessAudioWarning:
        "حسابات Business على إنستجرام مقيدة في المكتبة الموسيقية؛ استخدم أصواتاً أصلية أو مرخصة للأعمال لتفادي كتم الصوت.",
      titleRequired: 0,
      coverTextGuidance: "صمم غلاف 9:16 مع عنوان في منطقة الأمان الوسطى (1:1) عشان يظهر مظبوط في الجريد.",
      postingNotes: "المشاركات في الرسائل الخاصة (DM Sends) من أقوى إشارات التوصية حالياً.",
      source: "Meta / Instagram Creators Official Guidance (Adam Mosseri updates, verified 2026-12-16)",
      lastVerifiedAt: "2026-12-16",
      updatedAt: now,
    },
    {
      id: "rule-youtube-shorts",
      platform: "youtube_shorts",
      displayNameAr: "يوتيوب شورتس",
      displayNameEn: "YouTube Shorts",
      suggestedLengthSec: "20-45 ثانية (أول ثانيتين حاسمتان لمنع السحب)",
      maxHashtags: 3,
      captionGuidance:
        "العنوان هو الأهم هنا (أقل من 60 حرف مع كلمة بحث واضحة + #Shorts اختياري).",
      soundGuidance: "استخدم صوتك الأساسي أو صوت من مكتبة يوتيوب شورتس الآمنة لتفادي مطالبات الحقوق.",
      watermarkWarning:
        "تحذير: يوتيوب يكتشف تلقائياً شعارات TikTok/Reels ويقلل توزيع الفيديو المعاد رفعه بالعلامة المائية.",
      businessAudioWarning:
        "المقاطع التجارية فوق 60 ثانية قد تواجه قيود حقوق ملكية موسيقية؛ الصوت الأصلي هو الأكثر أماناً للعلامات التجارية.",
      titleRequired: 1,
      coverTextGuidance: "اختر إطاراً واضحاً من الفيديو وقت الرفع عبر الموبايل واكتب عليه عنوان واضح من 3-4 كلمات.",
      postingNotes: "راقب نسبة Viewed vs Swiped Away في أول ثانيتين؛ الهدف فوق 65% للمقاطع القصيرة.",
      source: "YouTube Creators & Shorts Help Documentation (verified 2026-12-16)",
      lastVerifiedAt: "2026-12-16",
      updatedAt: now,
    },
    {
      id: "rule-facebook-reels",
      platform: "facebook_reels",
      displayNameAr: "فيسبوك ريلز",
      displayNameEn: "Facebook Reels",
      suggestedLengthSec: "20-50 ثانية",
      maxHashtags: 4,
      captionGuidance:
        "فيسبوك يفضل سطر افتتاحي واضح وسؤال مباشر يفتح تعليقات ومشاركات مع العائلة والأصحاب.",
      soundGuidance: "مكتبة Meta Sound Collection مجانية وآمنة لصفحات البيزنس.",
      watermarkWarning:
        "تحذير: تجنب رفع ملفات فيها علامة مائية من منصات أخرى لأن أنظمة Meta تقلل اقتراحها.",
      businessAudioWarning:
        "صفحات البيزنس تحصل على وصول أفضل باستخدام Meta Sound Collection أو التعليق الصوتي الأصلي.",
      titleRequired: 0,
      coverTextGuidance: "كلمات كبيرة بتباين عالي لأن شريحة كبيرة تشاهد بدون صوت في الثواني الأولى.",
      postingNotes: "فعّل الرد التلقائي أو ثبّت تعليق فيه الخطوة التالية أو لينك المنتج لو هدفك مبيعات.",
      source: "Meta for Creators / Facebook Reels Documentation (verified 2026-12-16)",
      lastVerifiedAt: "2026-12-16",
      updatedAt: now,
    },
  ];

  for (const r of rules) {
    db.insert(platformRules).values(r).onConflictDoNothing().run();
  }

  // 3. Verified Algorithm Knowledge Base
  const kbSeeds: Array<typeof knowledgeEntries.$inferInsert> = [
    {
      id: "kb-yt-swipe-away",
      platform: "youtube_shorts",
      statement:
        "نسبة المشاهدة مقابل السحب السريع (Viewed vs Swiped Away) في أول ثانيتين هي البوابة الأولى لانتشار الفيديو في YouTube Shorts، مع استهداف إكمال يتجاوز 65% للمقاطع أقل من 30 ثانية.",
      source: "YouTube Creators Official Shorts Guidance",
      sourceUrl: "https://support.google.com/youtube/answer/10343433",
      sourceType: "official",
      dateVerified: "2026-12-16",
      confidence: "high",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-yt-watermark",
      platform: "youtube_shorts",
      statement:
        "يوتيوب يكتشف العلامات المائية الخاصة بالمنصات المنافسة (مثل TikTok) ويقلل اقتراح الفيديو تلقائياً؛ يجب رفع ملف نظيف بدون شعارات.",
      source: "YouTube Shorts Originality Guidelines",
      sourceUrl: "https://support.google.com/youtube/topic/10343432",
      sourceType: "official",
      dateVerified: "2026-12-16",
      confidence: "high",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-tt-followers-independent",
      platform: "tiktok",
      statement:
        "عدد المتابعين أو نجاح فيديوهات سابقة ليس عاملاً مباشراً في خوارزمية صفحة For You؛ كل فيديو يُختبر على شريحة أولية صغيرة ثم يتوسع بناءً على الإكمال وإعادة المشاهدة والمشاركات.",
      source: "TikTok Transparency Center — How TikTok Recommends Videos",
      sourceUrl: "https://www.tiktok.com/transparency/en/recommendation-system/",
      sourceType: "official",
      dateVerified: "2026-12-16",
      confidence: "high",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-tt-search-indexing",
      platform: "tiktok",
      statement:
        "تيك توك يفهرس الكلام المنطوق في الفيديو والنص المكتوب على الشاشة والكابشن لتصنيف المحتوى وإظهاره في نتائج البحث.",
      source: "TikTok Creator Academy / Search Discovery Insights",
      sourceUrl: "https://www.tiktok.com/creators/creator-portal/",
      sourceType: "reputable_analysis",
      dateVerified: "2026-12-16",
      confidence: "high",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-ig-dm-sends",
      platform: "instagram_reels",
      statement:
        "إرسال الريل في الرسائل الخاصة (DM Sends) ووقت المشاهدة واللايكات لكل وصول هم أهم ثلاث إشارات لنشر الريل لغير المتابعين على إنستجرام.",
      source: "Instagram / Adam Mosseri Creator Ranking Updates",
      sourceUrl: "https://about.instagram.com/blog/announcements/shedding-more-light-on-how-instagram-works",
      sourceType: "official",
      dateVerified: "2026-12-16",
      confidence: "high",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-ig-hashtags-cap",
      platform: "instagram_reels",
      statement:
        "الهاشتاجات الكثيرة لم تعد تصنع فرقاً كبيراً على إنستجرام مقارنة بالكلمات الطبيعية في الكابشن والنص على الفيديو؛ يفضل 3-5 هاشتاجات دقيقة فقط.",
      source: "Instagram Creators Guidance",
      sourceUrl: "https://creators.instagram.com/",
      sourceType: "official",
      dateVerified: "2026-12-16",
      confidence: "medium",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-all-loop-rewatch",
      platform: "all",
      statement:
        "النهاية التي ترتبط بسلاسة بالثانية الأولى أو تدفع المشاهد لإعادة اللقطة ترفع معدل الإكمال وإعادة المشاهدة عبر كل منصات الفيديو القصير.",
      source: "Cross-platform Creator Retention Analysis",
      sourceUrl: null,
      sourceType: "reputable_analysis",
      dateVerified: "2026-12-16",
      confidence: "medium",
      status: "approved",
      reviewedBy: "system-seed",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "kb-pending-example",
      platform: "tiktok",
      statement:
        "الفيديوهات التي تستخدم استطلاع رأي أو سؤال جدلي مهذب في أول 5 ثوانٍ تحصل على تعليقات أسرع في اختبارات الدفعة الأولى.",
      source: "Community Creator Observation (Egypt)",
      sourceUrl: null,
      sourceType: "community_observation",
      dateVerified: todayIso,
      confidence: "low",
      status: "pending",
      reviewedBy: null,
      createdAt: now,
      updatedAt: now,
    },
  ];

  for (const kb of kbSeeds) {
    db.insert(knowledgeEntries).values(kb).onConflictDoNothing().run();
  }

  // 4. Sources registry
  const sourceSeeds: Array<typeof sources.$inferInsert> = [
    {
      id: "google_trends_rss",
      name: "Google Trends مصر (RSS يومي)",
      kind: "rss",
      enabled: 1,
      requiresKey: 0,
      keyEnvVar: null,
      costPerRunUsd: 0,
      rateLimitPerHour: 12,
      reliabilityWeight: 0.9,
      tosWarning: null,
      lastStatus: "never",
      configJson: JSON.stringify({ geo: "EG" }),
    },
    {
      id: "google_news_rss",
      name: "أخبار جوجل مصر بالعربية (RSS)",
      kind: "rss",
      enabled: 1,
      requiresKey: 0,
      keyEnvVar: null,
      costPerRunUsd: 0,
      rateLimitPerHour: 12,
      reliabilityWeight: 0.85,
      tosWarning: null,
      lastStatus: "never",
      configJson: JSON.stringify({ hl: "ar", gl: "EG", ceid: "EG:ar" }),
    },
    {
      id: "wikimedia_pageviews",
      name: "ويكيبيديا العربية — الأكثر قراءة (REST API)",
      kind: "rest_api",
      enabled: 1,
      requiresKey: 0,
      keyEnvVar: null,
      costPerRunUsd: 0,
      rateLimitPerHour: 20,
      reliabilityWeight: 0.8,
      tosWarning: null,
      lastStatus: "never",
      configJson: JSON.stringify({ project: "ar.wikipedia.org" }),
    },
    {
      id: "youtube_public",
      name: "يوتيوب (RSS عام + oEmbed مجاني)",
      kind: "oembed",
      enabled: 1,
      requiresKey: 0,
      keyEnvVar: null,
      costPerRunUsd: 0,
      rateLimitPerHour: 20,
      reliabilityWeight: 0.85,
      tosWarning: null,
      lastStatus: "never",
      configJson: JSON.stringify({ channels: [] }),
    },
    {
      id: "youtube_data_api",
      name: "YouTube Data API v3 (الأكثر رواجاً في مصر)",
      kind: "rest_api",
      enabled: process.env.YOUTUBE_API_KEY ? 1 : 0,
      requiresKey: 1,
      keyEnvVar: "YOUTUBE_API_KEY",
      costPerRunUsd: 0,
      rateLimitPerHour: 30,
      reliabilityWeight: 0.95,
      tosWarning: "يستخدم حصة مجانية 10,000 وحدة يومياً (طلب videos.list يستهلك وحدة واحدة).",
      lastStatus: process.env.YOUTUBE_API_KEY ? "never" : "disabled",
      configJson: JSON.stringify({ regionCode: "EG" }),
    },
    {
      id: "user_pasted_link",
      name: "روابط المستخدمين من For You (oEmbed)",
      kind: "oembed",
      enabled: 1,
      requiresKey: 0,
      keyEnvVar: null,
      costPerRunUsd: 0,
      rateLimitPerHour: 60,
      reliabilityWeight: 0.75,
      tosWarning: null,
      lastStatus: "ok",
      configJson: "{}",
    },
    {
      id: "admin_manual",
      name: "إضافات المشرف اليدوية والميمز الموثقة",
      kind: "manual",
      enabled: 1,
      requiresKey: 0,
      keyEnvVar: null,
      costPerRunUsd: 0,
      rateLimitPerHour: 100,
      reliabilityWeight: 0.9,
      tosWarning: null,
      lastStatus: "ok",
      configJson: "{}",
    },
    {
      id: "paid_social_provider",
      name: "مزود بيانات سوشيال مدفوع (اختياري — معطل افتراضياً)",
      kind: "paid_optional",
      enabled: 0,
      requiresKey: 1,
      keyEnvVar: "PAID_SOCIAL_PROVIDER_KEY",
      costPerRunUsd: 0.15,
      rateLimitPerHour: 2,
      reliabilityWeight: 0.7,
      tosWarning:
        "تحذير التكلفة وشروط الاستخدام: مزودو بيانات TikTok/Instagram غير الرسميين (مثل Apify/RapidAPI) مدفوعون (~$15-$49/شهر) وقد يتعارض بعضهم مع شروط المنصات؛ معطّل افتراضياً.",
      lastStatus: "disabled",
      configJson: "{}",
    },
  ];

  for (const src of sourceSeeds) {
    db.insert(sources).values(src).onConflictDoNothing().run();
  }

  // 5. Initial Manual Curated Formats / Memes (explicitly tagged dataOrigin: 'manual')
  const manualTrendSeeds = [
    {
      id: "trend-manual-expectation-reality",
      type: "format" as const,
      title: "فورمات: المتوقع vs الواقع في شغلك أو يومك",
      description:
        "فورمات قصير متكرر في ريلز وتيك توك مصر: لقطة سريعة مثالية (المتوقع) يليها قطع مفاجئ للحظة الكواليس الحقيقية أو الغلطة الشائعة، ثم نصيحة عملية تحل المشكلة.",
      examples: [
        "صاحب مطعم يعرض طلب مثالي vs زحمة المطبخ قبل الفطار",
        "مبرمج أو مصمم يعرض اللقطة المثالية vs تعديلات العميل الساعة 12 بالليل",
      ],
      platforms: ["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"],
      niches: ["عام", "أكل ومطاعم", "بزنس ومتاجر", "تعليم", "كوميديا"],
      memeDetails: {
        whereUsed: "تيك توك وإنستجرام ريلز في مصر والوطن العربي",
        tone: "ساخر لطيف وقريب من الواقع بدون إهانة للعميل",
        jokeStructure: "توقّع مثالي (2 ثانية) -> قطع سريع لواقع مرهق أو مضحك (3 ثوانٍ) -> حل عملي سريع.",
        suitableUse: "إظهار مجهودك الحقيقي وراء المنتج أو كسر الجمود مع جمهورك.",
        badUse: "الشكوى المباشرة من العملاء أو السخرية من عميل معين.",
        verificationStatus: "verified" as const,
      },
    },
    {
      id: "trend-manual-3-mistakes-price",
      type: "format" as const,
      title: "فورمات: 3 حاجات بتدفع فيها فلوس على الفاضي",
      description:
        "أسلوب توعوي سريع ينتشر بشدة في محتوى الميزانية، الأكل، التقنية، والملابس: تقديم 3 بدائل أو أخطاء شائعة في أول 20 ثانية بنبرة صديق ناصح.",
      examples: [
        "3 حاجات في السوبرماركت بتشتريها أغلى على الفاضي",
        "3 غلطات في إعلانات صفحة محلك بتحرق الميزانية",
      ],
      platforms: ["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"],
      niches: ["بزنس", "تسوق", "تعليم", "أكل", "تقنية", "رياضة"],
      memeDetails: null,
    },
    {
      id: "trend-manual-pov-customer",
      type: "meme" as const,
      title: "ميم POV: لما الزبون يقولك «ممكن تعديل بسيط؟»",
      description:
        "ميم منتشر بين أصحاب المتاجر والفريلانسرز والمصورين والمطاعم لتجسيد المواقف المتكررة مع الطلبات المفاجئة بطريقة خفيفة.",
      examples: [
        "صاحب براند ملابس قبل الشحن بنص ساعة",
        "محل قهوة لما حد يطلب 7 تعديلات في كوباية واحدة",
      ],
      platforms: ["tiktok", "instagram_reels"],
      niches: ["بزنس", "كوميديا", "تصميم", "أكل ومشروبات"],
      memeDetails: {
        whereUsed: "تيك توك مصر والخليج وسط أصحاب المشاريع الصغيرة",
        tone: "خفيف ومضحك ومشترك بين البائع والمشتري",
        jokeStructure: "نص على الشاشة POV: ... + تعبير وش صامت 2 ثانية + رد فعل مبالغ فيه لطيف.",
        suitableUse: "بناء ألفة مع المتابعين وشرح حدود الخدمة أو جودة الشغل بطريقة ظريفة.",
        badUse: "السخرية الجارحة من الناس اللي بتسأل على السعر.",
        verificationStatus: "verified" as const,
      },
    },
    {
      id: "trend-manual-unverified-meme",
      type: "meme" as const,
      title: "ميم غير مؤكد: إفيه صوتي متداول بدون سياق واضح",
      description: "ميم رُصد اسمه فقط دون التحقق من معناه الكامل أو سياقه الأصلي — محجوب عن التوليد لحين التحقق.",
      examples: [],
      platforms: ["tiktok"],
      niches: ["كوميديا"],
      memeDetails: {
        whereUsed: "تيك توك",
        tone: "غير مؤكد",
        jokeStructure: "غير مؤكد",
        suitableUse: "غير مؤكد",
        badUse: "غير مؤكد",
        verificationStatus: "unverified" as const,
      },
    },
  ];

  for (const m of manualTrendSeeds) {
    const existing = db.select().from(trends).where(eq(trends.id, m.id)).get();
    if (!existing) {
      const scored = computeTrendScore({
        firstSeenAt: now - 1000 * 60 * 60 * 18,
        lastSeenAt: now - 1000 * 60 * 60 * 2,
        observationCount: 4,
        distinctCreators: 4,
        distinctPlatforms: m.platforms.length,
        distinctSources: 1,
        avgSourceReliability: 0.9,
        nowMs: now,
      });
      db.insert(trends)
        .values({
          id: m.id,
          type: m.type,
          title: m.title,
          normalizedKey: buildCanonicalKey(m.title),
          aliasesJson: "[]",
          description: m.description,
          examplesJson: JSON.stringify(m.examples),
          platformsJson: JSON.stringify(m.platforms),
          country: "EG",
          language: "ar",
          nichesJson: JSON.stringify(m.niches),
          firstSeenAt: now - 1000 * 60 * 60 * 18,
          lastSeenAt: now - 1000 * 60 * 60 * 2,
          sourceLinksJson: JSON.stringify([
            {
              sourceId: "admin_manual",
              sourceName: "تحرير المشرف (ملاحظة يدوية)",
              url: null,
              collectedAt: new Date(now).toISOString(),
            },
          ]),
          confidence: scored.confidence,
          score: scored.totalScore,
          scoreBreakdownJson: JSON.stringify(scored),
          stage: scored.stage,
          safetyFlagsJson: "[]",
          requiresHumanReview: 0,
          isBlocked: 0,
          dataOrigin: "manual",
          memeDetailsJson: m.memeDetails ? JSON.stringify(m.memeDetails) : null,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      db.insert(trendObservations)
        .values({
          id: crypto.randomUUID(),
          trendId: m.id,
          sourceId: "admin_manual",
          rawTitle: m.title,
          url: null,
          metricValue: 1,
          metricLabel: "ملاحظة تحريرية يدوية",
          creatorCount: 4,
          observedAt: now - 1000 * 60 * 60 * 2,
          dataOrigin: "manual",
        })
        .run();
    }
  }

  // 6. Seed demo/admin ONLY outside production (known passwords must never exist on Vercel/prod)
  if (process.env.SEED_DEMO_ACCOUNTS === "true" || process.env.NODE_ENV !== "production") {
  const adminEmail = "admin@trendshot.local";
  if (!db.select().from(users).where(eq(users.email, adminEmail)).get()) {
    const adminId = "user-admin-seed";
    db.insert(users)
      .values({
        id: adminId,
        email: adminEmail,
        passwordHash: hashPassword("AdminPass123!"),
        displayName: "مدير المنصة",
        role: "admin",
        theme: "system",
        uiLanguage: "ar",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(profiles)
      .values({
        id: "profile-admin-seed",
        userId: adminId,
        name: "حساب الإدارة التجريبي",
        creatorType: "صانع محتوى تعليمي",
        niche: "التسويق وصناعة المحتوى",
        subNiche: "فيديوهات قصيرة لأصحاب المشاريع",
        targetAudience: "شباب وأصحاب مشاريع صغيرة في مصر (20-35 سنة)",
        country: "EG",
        dialect: "egyptian_arabic",
        goal: "authority",
        platformsJson: JSON.stringify(["tiktok", "instagram_reels", "youtube_shorts"]),
        cameraMode: "on_camera",
        availablePeoplePlaces: "المكتب أو الاستوديو الصغير",
        equipment: "موبايل + مايك بويا + رينج لايت",
        timePerVideo: "45 دقيقة",
        budget: "مجاني",
        tone: "واضح وعملي ودمه خفيف",
        forbiddenTopicsJson: JSON.stringify(["سياسة", "أخبار حزينة"]),
        allowPoliticsReligion: 0,
        referenceLinksJson: "[]",
        onboardingCompleted: 1,
        isActive: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  const demoEmail = "demo@trendshot.local";
  if (!db.select().from(users).where(eq(users.email, demoEmail)).get()) {
    const demoId = "user-demo-seed";
    db.insert(users)
      .values({
        id: demoId,
        email: demoEmail,
        passwordHash: hashPassword("DemoPass123!"),
        displayName: "كريم — مطبخ الشارع",
        role: "user",
        theme: "light",
        uiLanguage: "ar",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    db.insert(profiles)
      .values({
        id: "profile-demo-seed",
        userId: demoId,
        name: "قناة الأكل السريع",
        creatorType: "صانع محتوى طبخ وتجربة أكل",
        niche: "الأكل والوصفات السريعة",
        subNiche: "أكل بيتي اقتصادي وسندوتشات",
        targetAudience: "طلاب وموظفين في مصر عايزين وصفات سريعة بفلوس قليلة",
        country: "EG",
        dialect: "egyptian_arabic",
        goal: "reach",
        platformsJson: JSON.stringify(["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"]),
        cameraMode: "on_camera",
        availablePeoplePlaces: "مطبخ البيت",
        equipment: "موبايل وترايبود صغير",
        timePerVideo: "30 دقيقة",
        budget: "أقل من 100 جنيه للوصفة",
        tone: "شعبي لطيف وسريع الإيقاع",
        forbiddenTopicsJson: JSON.stringify(["السياسة"]),
        allowPoliticsReligion: 0,
        referenceLinksJson: "[]",
        onboardingCompleted: 1,
        isActive: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  }
  seededSqliteInstances.set(sqlite, true);
}

if (require.main === module) {
  seedDatabase();
  console.log("Database seeded successfully.");
}
