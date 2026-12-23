import type {
  CandidateConcept,
  CritiqueResult,
  GeneratedIdea,
} from "../types";
import type { platformRules, profiles, trends } from "@/db/schema";

type ProfileRow = typeof profiles.$inferSelect;
type TrendRow = typeof trends.$inferSelect;
type RuleRow = typeof platformRules.$inferSelect;

interface MockContext {
  profile: ProfileRow;
  candidateTrends: TrendRow[];
  rules: RuleRow[];
  rejectedTitles: string[];
  mode: "suggest" | "improve" | "ride_trend" | "pasted_link" | "content_week";
  userIdeaText?: string;
  pastedLinkMeta?: {
    url: string;
    title?: string;
    authorName?: string;
    platform?: string;
  };
}

function getPlatformAr(p: string): string {
  const map: Record<string, string> = {
    tiktok: "تيك توك",
    instagram_reels: "إنستجرام ريلز",
    youtube_shorts: "يوتيوب شورتس",
    facebook_reels: "فيسبوك ريلز",
  };
  return map[p] ?? p;
}

function buildPlatformAdaptations(
  profile: ProfileRow,
  rules: RuleRow[],
  title: string,
  niche: string,
  cta: string
) {
  const selectedPlatforms: string[] = JSON.parse(profile.platformsJson || '["tiktok"]');
  const isBusiness =
    profile.goal === "sales" ||
    profile.creatorType.includes("متجر") ||
    profile.creatorType.includes("بيزنس") ||
    profile.creatorType.includes("شركة");

  return selectedPlatforms.map((plat) => {
    const rule = rules.find((r) => r.platform === plat);
    const warnings: string[] = [];
    if (rule) {
      warnings.push(rule.watermarkWarning);
      if (isBusiness) warnings.push(rule.businessAudioWarning);
    }

    const cleanNicheTag = `#${niche.replace(/\s+/g, "_").slice(0, 20)}`;
    const baseTags =
      plat === "youtube_shorts"
        ? [cleanNicheTag, "#Shorts", "#مصر"]
        : [cleanNicheTag, "#ريلز", "#صناعة_محتوى", "#مصر"];

    const maxTags = rule?.maxHashtags ?? 4;

    return {
      platform: plat as "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels",
      platformNameAr: rule?.displayNameAr ?? getPlatformAr(plat),
      title: plat === "youtube_shorts" ? `${title.slice(0, 52)}` : null,
      caption:
        plat === "instagram_reels"
          ? `${title} — احفظ الفيديو ده عشان ترجعله أو ابعته لحد مهتم بـ ${niche}. ${cta}`
          : `${title} | ${cta}`,
      hashtags: baseTags.slice(0, maxTags),
      coverText: title.split(/\s+/).slice(0, 4).join(" "),
      suggestedLength: rule?.suggestedLengthSec ?? "20-35 ثانية",
      soundGuidance: isBusiness
        ? "استخدم صوتك الأصلي أو مكتبة الصوتيات التجارية (بدون أغاني عليها حقوق)."
        : rule?.soundGuidance ?? "صوتك الأصلي الواضح مع موسيقى خفيفة في الخلفية.",
      postingNote: rule?.postingNotes ?? "تفاعل مع أول التعليقات خلال أول ساعة.",
      warnings,
    };
  });
}

function formatTrendCitation(trend: TrendRow | null) {
  if (!trend) return null;
  const links = JSON.parse(trend.sourceLinksJson || "[]") as Array<{
    sourceName?: string;
    url?: string | null;
    collectedAt?: string;
  }>;
  const first = links[0] ?? {};
  return {
    trendId: trend.id,
    title: trend.title,
    sourceName: first.sourceName ?? "مصدر مرصود",
    sourceUrl: first.url ?? null,
    collectedAt: first.collectedAt ?? new Date(trend.lastSeenAt).toISOString(),
    stage: trend.stage as "emerging" | "rising" | "peak" | "fading" | "expired",
    confidence: trend.confidence,
    dataOrigin: trend.dataOrigin as "real" | "manual" | "mock",
  };
}

function dialectCopy(
  dialect: ProfileRow["dialect"],
  variants: { eg: string; msa: string; en: string }
): string {
  if (dialect === "msa") return variants.msa;
  if (dialect === "english") return variants.en;
  return variants.eg;
}

export function mockGenerateCandidates(ctx: MockContext, count: number): CandidateConcept[] {
  const { profile, candidateTrends, mode } = ctx;
  const niche = profile.niche;
  const audience = profile.targetAudience;

  const angleTemplates = [
    {
      suffix: "الغلطة اللي بتضيع مجهود الناس في",
      angle: "تصحيح خطأ شائع سريع في أول ثانيتين",
      hook: `لو بتعمل ده في ${niche}.. وقف فوراً عشان بتضيع وقتك!`,
    },
    {
      suffix: "المتوقع vs الواقع في",
      angle: "مقارنة سريعة تكسر الصورة المثالية",
      hook: `الناس فاكرة إن ${niche} سهل.. شوف اللي بيحصل بجد في الكواليس`,
    },
    {
      suffix: "تجربة عملية بميزانية بسيطة في",
      angle: "اختبار حقيقي خطوة بخطوة قدام الكاميرا",
      hook: `جربت أرخص طريقة في ${niche} عشان أقولك تستاهل ولا كلام فاضي`,
    },
    {
      suffix: "3 أسرار محدش بيقولهالك عن",
      angle: "قائمة مركزة عالية القيمة والحفظ",
      hook: `3 حاجات في ${niche} لو عرفتهم بدري كنت وفرت نص تعبك`,
    },
    {
      suffix: "رد على أشهر سؤال بيوصلني من",
      angle: "إجابة صريحة على اعتراض أو سؤال جمهورك",
      hook: `أكتر سؤال جالي من ${audience}: أبدأ إزاي من غير تعقيد؟`,
    },
    {
      suffix: "قبل وبعد في 25 ثانية:",
      angle: "تحول بصري ملموس يجذب الإكمال وإعادة المشاهدة",
      hook: `استنى شوف الفرق في الآخر خلال 20 ثانية بس`,
    },
    {
      suffix: "كواليس شغلانة محدش بيشوفها في",
      angle: "قصة يومية قريبة من الناس تبني ثقة",
      hook: `ده اللي بيحصل في آخر 10 دقايق قبل ما نخلص شغل ${niche}`,
    },
    {
      suffix: "مقارنة سريعة بين اختيارين في",
      angle: "جدل لطيف يفتح تعليقات ومشاركات",
      hook: `تختار الاختيار الأول ولا التاني في ${niche}؟ اسمع الفرق الأول`,
    },
    {
      suffix: "خرافة منتشرة عن",
      angle: "تفنيد معلومة غلط منتشرة وسط المتابعين",
      hook: `بلاش تصدق الكلام اللي بيتقال عن ${niche} ده.. الدليل أهو`,
    },
  ];

  const out: CandidateConcept[] = [];
  for (let i = 0; i < count; i++) {
    const tmpl = angleTemplates[i % angleTemplates.length];
    const trend = candidateTrends.length > 0 ? candidateTrends[i % candidateTrends.length] : null;
    const baseTitle =
      mode === "improve" && ctx.userIdeaText
        ? `تطوير فكرتك (${i + 1}): ${ctx.userIdeaText.slice(0, 40)}`
        : mode === "pasted_link" && ctx.pastedLinkMeta?.title
          ? `نسخة أصلية مستوحاة من بنية: ${ctx.pastedLinkMeta.title.slice(0, 35)}`
          : trend
            ? `${tmpl.suffix} ${niche} (بربط مع: ${trend.title.slice(0, 35)})`
            : `${tmpl.suffix} ${niche}`;

    out.push({
      id: `cand-${i + 1}`,
      title: baseTitle,
      angle: tmpl.angle,
      trendId: trend ? trend.id : null,
      hookPreview: tmpl.hook,
      requiresEquipment: profile.equipment || "موبايل",
      fitReason: `مناسب لـ ${audience} وبأسلوب ${profile.tone || "عملي"}`,
    });
  }
  return out;
}

export function mockCritiqueCandidates(
  ctx: MockContext,
  candidates: CandidateConcept[]
): CritiqueResult[] {
  const rejectedLower = ctx.rejectedTitles.map((t) => t.toLowerCase());
  const forbidden: string[] = JSON.parse(ctx.profile.forbiddenTopicsJson || "[]");

  return candidates.map((c, idx) => {
    const reasons: string[] = [];
    const titleLower = c.title.toLowerCase();

    if (rejectedLower.some((r) => r && titleLower.includes(r.slice(0, 12)))) {
      reasons.push("فكرة قريبة من فكرة رفضها المستخدم سابقاً");
    }
    if (forbidden.some((f) => f && titleLower.includes(f.toLowerCase()))) {
      reasons.push("تتقاطع مع موضوعات منعها المستخدم في ملفه");
    }
    // Reject ~half of extra candidates in strict filter so only sharpest 3-7 survive
    const isTooGeneric = idx >= 3 && ctx.mode !== "content_week" && idx % 2 === 1;
    if (isTooGeneric) {
      reasons.push("زاوية عامة نسبياً والمشاهد السريع قد يسحب قبل الثانية 3");
    }

    const pass = reasons.length === 0;
    return {
      candidateId: c.id,
      marketerPass: pass,
      scrollerPass: pass,
      rejectionReasons: reasons,
      improvementHint: pass
        ? "اربط المثال بتفصيلة محلية ملموسة في أول ثانية واظهر النتيجة بوضوح."
        : reasons.join("؛ "),
      overallScore: pass ? 84 - idx * 3 : 42,
    };
  });
}

export function mockRefineIdeas(
  ctx: MockContext,
  survivors: CandidateConcept[]
): { ideas: GeneratedIdea[]; honestNote?: string } {
  const { profile, candidateTrends, rules, mode } = ctx;
  const isFaceless = profile.cameraMode === "faceless";
  const dialect = profile.dialect;

  if (survivors.length === 0) {
    return {
      ideas: [],
      honestNote:
        "لم تنجُ أي فكرة من فلتر الجودة الصارم لأن المرشحات كانت متكررة أو تتقاطع مع قيودك. جرب تعديل الموضوعات الممنوعة أو إضافة تريندات جديدة.",
    };
  }

  const ideas: GeneratedIdea[] = survivors.map((cand, index) => {
    const matchedTrend = cand.trendId
      ? candidateTrends.find((t) => t.id === cand.trendId) ?? null
      : null;

    const cta =
      profile.goal === "sales"
        ? dialectCopy(dialect, {
            eg: "اكتب كلمة 'تفاصيل' في كومنت أو ابعتلنا رسالة عشان نبعتلك العرض.",
            msa: "اكتب كلمة 'تفاصيل' في التعليقات أو راسلنا للحصول على التفاصيل.",
            en: "Comment 'DETAILS' or DM us to grab the offer.",
          })
        : profile.goal === "followers"
          ? dialectCopy(dialect, {
              eg: "اعمل فولو عشان الجزء التاني من السلسلة نازل بكرة.",
              msa: "تابع الحساب ليصلك الجزء الثاني غداً.",
              en: "Follow for part 2 dropping tomorrow.",
            })
          : dialectCopy(dialect, {
              eg: "احفظ الفيديو عندك وابعته لصاحبك اللي محتاج يسمع الكلام ده.",
              msa: "احفظ الفيديو وشاركه مع صديقك المهتم بهذا الموضوع.",
              en: "Save this for later and send it to a friend who needs it.",
            });

    const cameraSetup = isFaceless
      ? `تصوير بدون ظهور وجه (Faceless): لقطات قريبة لليدين/المنتج/الشاشة مع ${profile.equipment || "الموبايل"} وإضاءة شباك طبيعية + تعليق صوتي واضح.`
      : `تصوير أمام الكاميرا في (${profile.availablePeoplePlaces || "البيت/المكتب"}) باستخدام ${profile.equipment || "الموبايل"} بمستوى العين وإضاءة أمامية ناعمة.`;

    const hook1 = dialectCopy(dialect, {
      eg: `بلاش تعمل الغلطة دي في ${profile.niche} تاني.. شوف البديل في 20 ثانية!`,
      msa: `توقف عن ارتكاب هذا الخطأ الشائع في ${profile.niche}.. إليك البديل العملي.`,
      en: `Stop making this mistake in ${profile.niche}—here is the 20-second fix.`,
    });

    const hook2 = dialectCopy(dialect, {
      eg: matchedTrend
        ? `الناس كلها بتتكلم عن «${matchedTrend.title.slice(0, 36)}» بس محدش ربطه بـ ${profile.niche} بالطريقة دي!`
        : `لو معاك ${profile.budget || "أقل إمكانيات"} بس وعايز نتيجة حقيقية في ${profile.niche}.. ركز هنا.`,
      msa: matchedTrend
        ? `الجميع يتحدث عن «${matchedTrend.title.slice(0, 36)}» لكن هذه هي الزاوية العملية لمجال ${profile.niche}.`
        : `كيف تحقق نتيجة واضحة في ${profile.niche} بأقل وقت وإمكانيات؟`,
      en: `Everyone is talking about this right now, but here is how it actually applies to ${profile.niche}.`,
    });

    const hook3 = dialectCopy(dialect, {
      eg: `ده الفرق بين اللي بيكسب وقت ومجهود في ${profile.niche} واللي لسه بيلف في دايرة مقفولة.`,
      msa: `هذا هو الفارق الحقيقي بين الطريقة العشوائية والطريقة الاحترافية في ${profile.niche}.`,
      en: `Here is the exact difference between guessing and doing ${profile.niche} the smart way.`,
    });

    const script = dialectCopy(dialect, {
      eg: `${hook1} كتير من ${profile.targetAudience} بيقعوا في نفس الفخ عشان بيبصوا على الشكل الخارجي بس. بص على اللي بيحصل بجد: أول حاجة ركز على خطوة واحدة واضحة بدل ما تشتت نفسك، وتاني حاجة طبّق مثال عملي من يومك بأبسط أدوات عندك. ${matchedTrend ? `ومع موجة "${matchedTrend.title.slice(0, 40)}" اللي شغالة دلوقتي، ده أنسب وقت تجربها بطريقتك.` : ""} جرب الخطوة دي النهارده وقولي النتيجة إيه. ${cta}`,
      msa: `${hook1} يقع الكثير من ${profile.targetAudience} في نفس الخطأ بسبب التسرع. ركز أولاً على تطبيق خطوة واحدة واضحة، ثم قس النتيجة بأدواتك المتاحة. ${cta}`,
      en: `${hook1} Most people in ${profile.targetAudience} overcomplicate step one. Keep your setup simple, focus on one clear outcome, and test it today. ${cta}`,
    });

    const shotList = [
      {
        secondRange: "0-2 ث",
        shotType: isFaceless ? "لقطة قريبة (Close-up) سريعة" : "كادر متوسط أمام الكاميرا + زوم خفيف",
        visualAction: isFaceless
          ? "إظهار النتيجة النهائية أو المشكلة فوراً على المكتب/المطبخ بحركة يد سريعة"
          : "نظرة مباشرة للكاميرا مع حركة يد تلفت الانتباه وإظهار العنصر الأساسي",
        spokenLine: hook1,
        onScreenText: `⚠️ غلطة بتضيع مجهودك في ${profile.niche}`,
      },
      {
        secondRange: "3-9 ث",
        shotType: "لقطة تفصيلية (B-Roll) + قطع سريع",
        visualAction: "عرض مثال خاطئ شائع لمدة 3 ثوانٍ ثم قطع حاد للطريقة الصح",
        spokenLine: dialectCopy(dialect, {
          eg: `المشكلة مش في قلة الإمكانيات، المشكلة إننا بنبدأ من الخطوة الغلط وده اللي بيضيع الوقت.`,
          msa: `المشكلة ليست في قلة الإمكانيات، بل في البدء من الخطوة الخاطئة.`,
          en: `It's rarely a budget problem—it's starting from the wrong step.`,
        }),
        onScreenText: "الطريقة الغلط ❌ vs الصح ✅",
      },
      {
        secondRange: "10-20 ث",
        shotType: "عرض عملي خطوة بخطوة",
        visualAction: matchedTrend
          ? `تطبيق عملي سريع يربط الفكرة بزاوية "${matchedTrend.title.slice(0, 28)}"`
          : "تطبيق عملي واضح للمنتج أو النصيحة في خطوتين",
        spokenLine: dialectCopy(dialect, {
          eg: `الحل البسيط: اعمل الخطوة الأولى دي دلوقتي واختبرها في ${profile.timePerVideo || "نص ساعة"} بس.`,
          msa: `الحل العملي: طبق هذه الخطوة البسيطة وقس أثرها مباشرة.`,
          en: `Here is the exact 2-step fix you can shoot in under 30 minutes.`,
        }),
        onScreenText: "الخطوة العملية 1️⃣ 2️⃣",
      },
      {
        secondRange: "21-28 ث",
        shotType: "لقطة الختام (Loop / CTA)",
        visualAction: "العودة للكادر الأول مع نص يلخص الخلاصة",
        spokenLine: cta,
        onScreenText: profile.goal === "sales" ? "ابعت «تفاصيل» 👇" : "احفظه وجربه النهارده 📌",
      },
    ];

    const ideaTitle =
      mode === "content_week"
        ? `اليوم ${index + 1}: ${cand.title}`
        : cand.title;

    return {
      title: ideaTitle,
      oneSentenceConcept: `${cand.angle} موجه خصيصاً لـ ${profile.targetAudience} في مجال ${profile.niche}.`,
      targetViewer: profile.targetAudience,
      trendCitation: formatTrendCitation(matchedTrend),
      hooks: [hook1, hook2, hook3],
      shotList,
      spokenScript: script,
      onScreenText: [
        `غلطة في ${profile.niche}`,
        "الطريقة الصح ✅",
        profile.goal === "sales" ? "اطلب التفاصيل" : "احفظ الفيديو",
      ],
      cameraAndEditing: `${cameraSetup} قص كل وقفة نفس (Jump cuts) كل 2-3 ثوانٍ وحافظ على إيقاع سريع.`,
      soundGuidance:
        "سجل صوتك في مكان هادئ بدون صدى؛ ولو هتضيف موسيقى خليها -22dB تحت صوتك.",
      audioPlan: {
        whatToSay: hook1,
        deliveryTone: "نبرة طبيعية حماسية، ابدأ بقوة من غير صراخ",
        paceAndPauses: "إيقاع سريع، وقفة نصف ثانية قبل كشف النتيجة",
        music: "موسيقى خفيفة من مكتبة المنصة تحت الصوت (-22dB) أو بدون موسيقى",
        musicStartsAtSecond: 0,
        soundEffects: [
          { atSecond: 0, description: "صوت تنبيه خفيف مع أول كلمة" },
          { atSecond: 10, description: "مؤثر انتقال (whoosh) مع القطع للطريقة الصح" },
        ],
        syncNotes: "زامن المؤثرات مع القطعات البصرية كل 2-3 ثوانٍ",
      },
      endingAndCta: cta,
      platformAdaptations: buildPlatformAdaptations(profile, rules, ideaTitle, profile.niche, cta),
      whyItMayWork: `الخطاف يمس مشكلة يومية حقيقية عند ${profile.targetAudience} ويقدم تطبيقاً واضحاً يناسب (${profile.timePerVideo || "وقتك"}) بدون تكلفة إضافية.`,
      whatCouldMakeItFail:
        "لو الإضاءة ضعيفة أو الكلام في أول ثانيتين كان بطيء ومفيهوش عنصر بصري واضح، المشاهد هيسحب فوراً.",
      effortLevel:
        profile.timePerVideo?.includes("15") || profile.timePerVideo?.includes("30")
          ? "low"
          : "medium",
      urgencyWindow: matchedTrend
        ? matchedTrend.stage === "peak"
          ? "عاجل: خلال 24-48 ساعة قبل ما الموجة تهدأ"
          : "خلال 3-5 أيام القادمة (التريند في مرحلة نمو جيدة)"
        : "فكرة دائمة الصلاحية (تُصوّر في أي وقت هذا الأسبوع)",
      fallbackVersion: `نسخة أسهل في 10 دقائق: صور الشاشة أو المنتج بموبايلك في لقطة واحدة ثابتة واقرأ الـ 3 جمل الأساسية كتعليق صوتي فقط.`,
      rubric: {
        hookStrength: 8,
        profileRelevance: 9,
        freshness: matchedTrend ? 8 : 6,
        originality: 7,
        shareability: 8,
        feasibility: 9,
        goalFit: 8,
        judgementNote:
          "تقدير تحريري مبني على وضوح الخطاف وملاءمة التصوير لإمكانياتك (وليس ضماناً لعدد المشاهدات).",
      },
      scheduledDayLabel: mode === "content_week" ? `اليوم ${index + 1}` : undefined,
    };
  });

  return {
    ideas,
    honestNote:
      mode === "improve"
        ? "مراجعة صريحة: فكرتك الأساسية كويسة، لكن كانت محتاجة خطاف أقوى في أول ثانيتين وتطبيق عملي ملموس بدل الشرح النظري."
        : mode === "pasted_link"
          ? "تم تحليل البنية الإيقاعية للرابط المتاح واقتراح نسخة أصلية 100% تناسب تخصصك بدون نسخ أي جمل."
          : undefined,
  };
}
