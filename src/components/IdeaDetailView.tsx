"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clapperboard,
  ExternalLink,
  Mic,
  Music,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { BidiText } from "./BidiText";

interface ShotItem {
  secondRange: string;
  shotType: string;
  visualAction: string;
  spokenLine: string;
  onScreenText: string;
}

interface PlatformAdaptation {
  platform: string;
  platformNameAr: string;
  title: string | null;
  caption: string;
  hashtags: string[];
  coverText: string;
  suggestedLength: string;
  soundGuidance: string;
  postingNote: string;
  warnings: string[];
}

export interface FullIdeaRecord {
  id: string;
  profileId: string;
  mode: string;
  title: string;
  oneSentenceConcept: string;
  targetViewer: string;
  trendCitationJson: string | null;
  hooksJson: string;
  shotListJson: string;
  spokenScript: string;
  onScreenTextJson: string;
  cameraAndEditing: string;
  soundGuidance: string;
  audioPlanJson?: string | null;
  endingAndCta: string;
  platformAdaptationsJson: string;
  whyItMayWork: string;
  whatCouldMakeItFail: string;
  effortLevel: string;
  urgencyWindow: string;
  fallbackVersion: string;
  rubricJson: string;
  status: string;
  dataOrigin: "real_ai" | "mock_ai";
  providerName: string;
  modelName: string;
  promptVersion: string;
  createdAt: number;
}

export function IdeaDetailView({
  idea,
  extraActions,
}: {
  idea: FullIdeaRecord;
  extraActions?: React.ReactNode;
}) {
  const citation = idea.trendCitationJson ? JSON.parse(idea.trendCitationJson) : null;
  const hooks: string[] = JSON.parse(idea.hooksJson || "[]");
  const shotList: ShotItem[] = JSON.parse(idea.shotListJson || "[]");
  const onScreenText: string[] = JSON.parse(idea.onScreenTextJson || "[]");
  const adaptations: PlatformAdaptation[] = JSON.parse(idea.platformAdaptationsJson || "[]");
  const rubric = JSON.parse(idea.rubricJson || "{}");
  const audioPlan = idea.audioPlanJson ? JSON.parse(idea.audioPlanJson) : null;

  const [selectedPlatform, setSelectedPlatform] = useState(
    adaptations[0]?.platform ?? "tiktok"
  );
  const currentAdaptation =
    adaptations.find((a) => a.platform === selectedPlatform) ?? adaptations[0];

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {idea.dataOrigin === "mock_ai" ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--amber-soft)] text-[var(--amber-text)] font-bold">
                <AlertTriangle className="w-3.5 h-3.5" />
                تم التوليد بمحرك المحاكاة (Mock AI)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-strong)] font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                <BidiText>{idea.providerName} / {idea.modelName}</BidiText>
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-[var(--surface-muted)] text-[var(--text-muted)]">
              فيديو رأسي 9:16 (Master Idea)
            </span>
          </div>

          <Link
            href={`/ideas/${idea.id}/film`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white text-sm font-bold transition"
          >
            <Clapperboard className="w-4 h-4" />
            <span>وضع التصوير (لقطة بلقطة)</span>
          </Link>
        </div>

        <h1 className="text-xl sm:text-2xl font-extrabold leading-snug">
          <BidiText>{idea.title}</BidiText>
        </h1>
        <p className="text-sm sm:text-base text-[var(--text-muted)] leading-relaxed">
          <BidiText>{idea.oneSentenceConcept}</BidiText>
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-sm">
          <div className="card-muted p-3">
            <span className="font-bold text-xs text-[var(--text-muted)] block">المشاهد المستهدف</span>
            <BidiText>{idea.targetViewer}</BidiText>
          </div>
          <div className="card-muted p-3">
            <span className="font-bold text-xs text-[var(--text-muted)] block">توقيت النشر المقترح</span>
            <BidiText>{idea.urgencyWindow}</BidiText>
          </div>
        </div>

        {extraActions && <div className="pt-2">{extraActions}</div>}
      </div>

      {/* Observed Trend Facts vs Editorial Judgement */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="card p-4 space-y-2 border-s-4 border-s-emerald-500">
          <h2 className="font-bold text-sm text-emerald-700 dark:text-emerald-300">
            ١. حقائق مرصودة (بيانات المصدر)
          </h2>
          {citation ? (
            <div className="text-sm space-y-1.5">
              <p>
                <strong>التريند:</strong> <BidiText>{citation.title}</BidiText>
              </p>
              <p>
                <strong>المصدر:</strong> <BidiText>{citation.sourceName}</BidiText> (
                {citation.dataOrigin === "real" ? "بيانات حية" : "إدخال تحريري يدوي"})
              </p>
              <p>
                <strong>تاريخ الجمع:</strong>{" "}
                <BidiText>{new Date(citation.collectedAt).toLocaleString("ar-EG")}</BidiText>
              </p>
              <p>
                <strong>المرحلة:</strong> {citation.stage} • <strong>الثقة:</strong>{" "}
                {Math.round((citation.confidence ?? 0.5) * 100)}%
              </p>
              {citation.sourceUrl && (
                <a
                  href={citation.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--accent)] font-semibold hover:underline"
                >
                  <span>فتح رابط المصدر الأصلي</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              هذه فكرة دائمة الصلاحية (Evergreen) مبنية على ملفك وقواعد المنصات دون ربط إجباري بتريند مؤقت.
            </p>
          )}
        </section>

        <section className="card p-4 space-y-2 border-s-4 border-s-amber-500">
          <h2 className="font-bold text-sm text-amber-700 dark:text-amber-300">
            ٢. تقديرنا التسويقي (رأي تحريري — مش ضمان مشاهدات)
          </h2>
          <p className="text-sm">
            <strong>ليه ممكن تنجح:</strong> <BidiText>{idea.whyItMayWork}</BidiText>
          </p>
          <p className="text-sm text-[var(--text-muted)]">
            <strong>إيه اللي ممكن يبوظها:</strong> <BidiText>{idea.whatCouldMakeItFail}</BidiText>
          </p>
          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            <span>الخطاف: {rubric.hookStrength}/10</span>
            <span>الملاءمة: {rubric.profileRelevance}/10</span>
            <span>القابلية للمشاركة: {rubric.shareability}/10</span>
            <span>سهولة التصوير: {rubric.feasibility}/10</span>
          </div>
          {rubric.judgementNote && (
            <p className="text-xs text-[var(--text-muted)]">{rubric.judgementNote}</p>
          )}
        </section>
      </div>

      {/* 3 Alternative Hooks */}
      <section className="card p-5 space-y-3">
        <h2 className="font-bold text-base">٣ خطافات بديلة لأول ثانيتين (اختار الأنسب لطريقتك)</h2>
        <div className="space-y-2">
          {hooks.map((h, i) => (
            <div key={i} className="card-muted p-3 flex items-start gap-2.5 text-sm">
              <span className="w-6 h-6 rounded-full bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <p className="font-medium leading-relaxed">
                <BidiText>{h}</BidiText>
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Second-by-Second Shot List */}
      <section className="card p-5 space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2">
          <Camera className="w-4 h-4 text-[var(--accent)]" />
          <span>خطة التصوير ثانية بثانية</span>
        </h2>
        <div className="space-y-3">
          {shotList.map((shot, idx) => (
            <div key={idx} className="card-muted p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-[var(--accent)] text-white">
                  <BidiText>{shot.secondRange}</BidiText>
                </span>
                <span className="text-xs font-semibold text-[var(--text-muted)]">
                  <BidiText>{shot.shotType}</BidiText>
                </span>
              </div>
              <p className="text-sm">
                <strong>الحركة/الكادر:</strong> <BidiText>{shot.visualAction}</BidiText>
              </p>
              <p className="text-sm text-[var(--accent-strong)] dark:text-[var(--accent)] font-medium">
                <strong>الكلام:</strong> «<BidiText>{shot.spokenLine}</BidiText>»
              </p>
              {shot.onScreenText && (
                <p className="text-xs text-[var(--text-muted)]">
                  <strong>النص على الشاشة:</strong> <BidiText>{shot.onScreenText}</BidiText>
                </p>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Script, Camera, Sound, Fallback */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="card p-5 space-y-3">
          <h2 className="font-bold text-base flex items-center gap-2">
            <Mic className="w-4 h-4 text-[var(--accent)]" />
            <span>السكريبت الكامل والنص على الشاشة</span>
          </h2>
          <p className="text-sm leading-loose whitespace-pre-line card-muted p-3.5">
            <BidiText>{idea.spokenScript}</BidiText>
          </p>
          <div className="text-xs space-y-1">
            <strong>عناوين مقترحة على الشاشة:</strong>
            <div className="flex flex-wrap gap-1.5">
              {onScreenText.map((t, i) => (
                <span key={i} className="px-2 py-1 rounded bg-[var(--surface-muted)] border border-[var(--border)]">
                  <BidiText>{t}</BidiText>
                </span>
              ))}
            </div>
          </div>
          <p className="text-sm">
            <strong>الخاتمة والـ CTA:</strong> <BidiText>{idea.endingAndCta}</BidiText>
          </p>
        </section>

        <section className="card p-5 space-y-3">
          <h2 className="font-bold text-base">توجيهات الكاميرا والمونتاج والصوت</h2>
          <p className="text-sm leading-relaxed">
            <strong>الكاميرا والمونتاج:</strong> <BidiText>{idea.cameraAndEditing}</BidiText>
          </p>
          <p className="text-sm leading-relaxed">
            <strong>الصوت:</strong> <BidiText>{idea.soundGuidance}</BidiText>
          </p>
          <div className="card-muted p-3 border-s-4 border-s-[var(--accent)]">
            <div className="text-xs font-bold text-[var(--accent)] mb-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>النسخة الأبسط (لو وقتك ضيق)</span>
            </div>
            <p className="text-sm">
              <BidiText>{idea.fallbackVersion}</BidiText>
            </p>
          </div>
        </section>
      </div>

      {/* الصوت: الكلام ونبرة الإلقاء والموسيقى والمؤثرات بالثانية */}
      <section className="card p-5 space-y-3">
        <h2 className="font-bold text-base flex items-center gap-2">
          <Music className="w-4 h-4 text-[var(--accent)]" />
          <span>الصوت</span>
        </h2>
        {audioPlan ? (
          <div className="space-y-2 text-sm">
            <p><strong>هتقول إيه:</strong> <BidiText>{audioPlan.whatToSay}</BidiText></p>
            <p><strong>نبرة الإلقاء:</strong> <BidiText>{audioPlan.deliveryTone}</BidiText></p>
            <p><strong>الإيقاع والوقفات:</strong> <BidiText>{audioPlan.paceAndPauses}</BidiText></p>
            <p>
              <strong>الموسيقى:</strong> <BidiText>{audioPlan.music}</BidiText>
              {typeof audioPlan.musicStartsAtSecond === "number" && (
                <> (تبدأ من الثانية {audioPlan.musicStartsAtSecond})</>
              )}
            </p>
            {Array.isArray(audioPlan.soundEffects) && audioPlan.soundEffects.length > 0 && (
              <div>
                <strong>المؤثرات بالثانية:</strong>
                <ul className="mt-1 space-y-1">
                  {audioPlan.soundEffects.map((e: { atSecond: number; description: string }, i: number) => (
                    <li key={i} className="card-muted p-2">
                      <span className="font-bold" dir="ltr">{e.atSecond}s</span>{" "}
                      <BidiText>{e.description}</BidiText>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p><strong>التزامن:</strong> <BidiText>{audioPlan.syncNotes}</BidiText></p>
          </div>
        ) : (
          <p className="text-sm"><BidiText>{idea.soundGuidance}</BidiText></p>
        )}
      </section>

      {/* Platform Adaptations */}
      {adaptations.length > 0 && (
        <section className="card p-5 space-y-4">
          <h2 className="font-bold text-base">تكييف النشر لكل منصة (من نفس الفيديو 9:16)</h2>
          <div className="flex flex-wrap gap-2">
            {adaptations.map((ad) => (
              <button
                key={ad.platform}
                type="button"
                onClick={() => setSelectedPlatform(ad.platform)}
                className={`px-3.5 py-2 rounded-xl text-sm font-semibold border transition ${
                  currentAdaptation?.platform === ad.platform
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                {ad.platformNameAr}
              </button>
            ))}
          </div>

          {currentAdaptation && (
            <div className="card-muted p-4 space-y-2.5 text-sm">
              {currentAdaptation.title && (
                <p>
                  <strong>العنوان (مطلوب هنا):</strong>{" "}
                  <BidiText>{currentAdaptation.title}</BidiText>
                </p>
              )}
              <p>
                <strong>الكابشن:</strong> <BidiText>{currentAdaptation.caption}</BidiText>
              </p>
              <p>
                <strong>الهاشتاجات:</strong>{" "}
                <BidiText>{currentAdaptation.hashtags.join(" ")}</BidiText>
              </p>
              <p>
                <strong>نص الغلاف (Cover):</strong>{" "}
                <BidiText>{currentAdaptation.coverText}</BidiText>
              </p>
              <p>
                <strong>الطول المقترح:</strong> {currentAdaptation.suggestedLength}
              </p>
              <p>
                <strong>توجيه الصوت:</strong> <BidiText>{currentAdaptation.soundGuidance}</BidiText>
              </p>
              <p>
                <strong>ملاحظة نشر:</strong> <BidiText>{currentAdaptation.postingNote}</BidiText>
              </p>

              {currentAdaptation.warnings.length > 0 && (
                <div className="mt-2 p-3 rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)] space-y-1 text-xs">
                  <div className="font-bold flex items-center gap-1">
                    <ShieldAlert className="w-4 h-4" />
                    <span>تنبيهات المنصة (العلامة المائية وحقوق الصوت):</span>
                  </div>
                  {currentAdaptation.warnings.map((w, idx) => (
                    <p key={idx}>• {w}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
