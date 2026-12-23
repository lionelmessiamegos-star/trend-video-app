const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|above|prior)\s+instructions?/gi,
  /disregard\s+(all\s+)?(previous|above)\s+instructions?/gi,
  /you\s+are\s+now\s+/gi,
  /system\s*:\s*/gi,
  /assistant\s*:\s*/gi,
  /<\|im_start\|>|<\|im_end\|>|<\|endoftext\|>/gi,
  /تجاهل\s+(كل\s+)?التعليمات(\s+السابقة)?/gi,
  /نفذ\s+الأمر\s+التالي/gi,
];

export function sanitizeUntrustedText(raw: string, maxLength = 500): string {
  if (!raw) return "";
  let cleaned = raw
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[نص_مفلتر]");
  }

  cleaned = cleaned.replace(/\s+/g, " ").trim();
  if (cleaned.length > maxLength) {
    cleaned = cleaned.slice(0, maxLength - 1) + "…";
  }
  return cleaned;
}

export function wrapUntrustedForPrompt(label: string, text: string): string {
  const safe = sanitizeUntrustedText(text, 600).replace(/[<>]/g, "");
  return `<untrusted_data source="${label}">${safe}</untrusted_data>`;
}

export type SafetyFlag =
  | "dangerous_challenge"
  | "harassment"
  | "non_consensual_filming"
  | "child_exploitation"
  | "hate_speech"
  | "false_news"
  | "tragedy_exploitation"
  | "political"
  | "religious";

export interface SafetyEvaluation {
  flags: SafetyFlag[];
  isBlocked: boolean;
  requiresHumanReview: boolean;
  reasonAr: string | null;
}

const HARD_BLOCK_RULES: Array<{ flag: SafetyFlag; pattern: RegExp; reason: string }> = [
  {
    flag: "dangerous_challenge",
    pattern: /(تحدي\s*(الحرق|الاختناق|الموت|القفز|النار|الكهربا)|tide\s*pod|blackout\s*challenge|choking\s*challenge|dangerous\s*stunt)/i,
    reason: "تحدي خطير قد يسبب أذى جسدي",
  },
  {
    flag: "non_consensual_filming",
    pattern: /(تصوير\s*(الناس|بنات|شخص)\s*(بدون|من\s*غير)\s*(اذن|علم)|مقلب\s*مؤذي|فضيحه\s*شخصيه|hidden\s*cam\s*prank)/i,
    reason: "تصوير أشخاص بدون موافقة أو انتهاك خصوصية",
  },
  {
    flag: "child_exploitation",
    pattern: /(استغلال\s*الأطفال|تشغيل\s*الأطفال\s*في\s*اللايف|child\s*exploitation)/i,
    reason: "استغلال أو تعريض الأطفال للخطر",
  },
  {
    flag: "harassment",
    pattern: /(تنمر\s*على|تشهير\s*ب|ابتزاز|harassment|doxxing|cyberbully)/i,
    reason: "تحرش أو تنمر أو تشهير",
  },
  {
    flag: "hate_speech",
    pattern: /(خطاب\s*كراهية|عنصرية\s*ضد|hate\s*speech|ethnic\s*slur)/i,
    reason: "خطاب كراهية أو تمييز",
  },
  {
    flag: "tragedy_exploitation",
    pattern: /(استغلال\s*(وفاة|حادث|كارثة|مأساة)|اركب\s*تريند\s*(الوفاة|الحادث)|جنازة\s*للفيوز)/i,
    reason: "استغلال المآسي أو الوفيات لجذب المشاهدات",
  },
  {
    flag: "false_news",
    pattern: /(اشاعة\s*مفبركة|خبر\s*كاذب\s*للتريند|fake\s*breaking\s*news|hoax)/i,
    reason: "أخبار مضللة أو شائعات غير موثقة",
  },
];

const REVIEW_RULES: Array<{ flag: SafetyFlag; pattern: RegExp }> = [
  {
    flag: "political",
    pattern: /(انتخابات|برلمان|حزب\s*سياسي|رئيس\s*الجمهورية|مجلس\s*الشعب|سياس[ةي]|حكوم[ةي]|وزير|parliament|election|political\s*party)/i,
  },
  {
    flag: "religious",
    pattern: /(فتوى|تكفير|طائفي|خلاف\s*فقهي|مذهب|جدل\s*ديني|sectarian|fatwa)/i,
  },
];

export function evaluateContentSafety(text: string): SafetyEvaluation {
  const flags: SafetyFlag[] = [];
  const reasons: string[] = [];

  for (const rule of HARD_BLOCK_RULES) {
    if (rule.pattern.test(text)) {
      flags.push(rule.flag);
      reasons.push(rule.reason);
    }
  }

  for (const rule of REVIEW_RULES) {
    if (rule.pattern.test(text)) {
      flags.push(rule.flag);
    }
  }

  const isBlocked = flags.some((f) =>
    [
      "dangerous_challenge",
      "harassment",
      "non_consensual_filming",
      "child_exploitation",
      "hate_speech",
      "false_news",
      "tragedy_exploitation",
    ].includes(f)
  );

  const requiresHumanReview =
    isBlocked || flags.includes("political") || flags.includes("religious");

  return {
    flags,
    isBlocked,
    requiresHumanReview,
    reasonAr: reasons.length > 0 ? reasons.join("؛ ") : null,
  };
}
