"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ExternalLink,
  Flame,
  Link2,
  Music,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BidiText } from "@/components/BidiText";
import { useSessionData } from "@/lib/use-session";
import { arabicGenerateError, postGenerateIdeas } from "@/lib/generate-client";

interface TrendRow {
  id: string;
  type: string;
  title: string;
  description: string;
  platformsJson: string;
  country: string;
  language: string;
  nichesJson: string;
  firstSeenAt: number;
  lastSeenAt: number;
  sourceLinksJson: string;
  confidence: number;
  score: number;
  scoreBreakdownJson: string;
  stage: "emerging" | "rising" | "peak" | "fading" | "expired";
  safetyFlagsJson: string;
  requiresHumanReview: number;
  dataOrigin: "real" | "manual" | "mock";
  memeDetailsJson: string | null;
}

const STAGE_LABELS: Record<string, { label: string; cls: string }> = {
  emerging: { label: "صاعد في بدايته", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  rising: { label: "بيكبر بسرعة", cls: "bg-teal-500/15 text-teal-700 dark:text-teal-300" },
  peak: { label: "في ذروته", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  fading: { label: "بيهدأ", cls: "bg-slate-500/15 text-[var(--text-muted)]" },
  expired: { label: "منتهي", cls: "bg-red-500/15 text-red-600" },
};

const TYPE_LABELS: Record<string, string> = {
  topic: "موضوع",
  meme: "ميم",
  sound: "صوت",
  format: "فورمات",
  hashtag: "هاشتاج",
  challenge: "تحدي",
  event: "حدث",
};

export default function TrendsPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [trends, setTrends] = useState<TrendRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [originFilter, setOriginFilter] = useState("");
  const [query, setQuery] = useState("");

  const [linkUrl, setLinkUrl] = useState("");
  const [linkNote, setLinkNote] = useState("");
  const [submittingLink, setSubmittingLink] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<string | null>(null);

  const [ridingId, setRidingId] = useState<string | null>(null);
  const [sounds, setSounds] = useState<Array<{ name: string; description: string; count: number; lastSeenAt: number; sources: string[] }>>([]);
  const [soundsNote, setSoundsNote] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadTrends = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (stageFilter) params.set("stage", stageFilter);
      if (typeFilter) params.set("type", typeFilter);
      if (originFilter) params.set("origin", originFilter);
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/trends?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (res.ok) setTrends(json.trends ?? []);
    } finally {
      setLoading(false);
    }
  }, [stageFilter, typeFilter, originFilter, query]);

  useEffect(() => {
    if (!sessionLoading && user) loadTrends();
  }, [sessionLoading, user, loadTrends]);

  useEffect(() => {
    if (sessionLoading || !user) return;
    const params = activeProfile ? `?profileId=${activeProfile.id}` : "";
    fetch(`/api/trends/sounds${params}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        setSounds(json.sounds ?? []);
        setSoundsNote(json.honestNote ?? null);
      })
      .catch(() => setSoundsNote("تعذر تحميل الأصوات الرايجة حالياً."));
  }, [sessionLoading, user, activeProfile]);

  useEffect(() => {
    if (!sessionLoading && !sessionError && !user) {
      router.replace("/login");
    }
  }, [sessionLoading, sessionError, user, router]);

  if (sessionError) {
    return (
      <AppShell user={null}>
        <div className="card p-6 text-center space-y-3">
          <p className="text-red-600">{sessionError}</p>
          <button
            type="button"
            onClick={reloadSession}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            إعادة المحاولة
          </button>
        </div>
      </AppShell>
    );
  }

  if (!sessionLoading && !user) {
    return null;
  }

  async function handleSubmitLink(e: React.FormEvent) {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    setSubmittingLink(true);
    setLinkFeedback(null);
    setActionError(null);
    try {
      const res = await fetch("/api/trends/submit-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: linkUrl.trim(), note: linkNote.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر إضافة الرابط");
      setLinkFeedback(`تم رصد الرابط وإضافته: ${json.title}`);
      setLinkUrl("");
      setLinkNote("");
      await loadTrends();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "خطأ في الرابط");
    } finally {
      setSubmittingLink(false);
    }
  }

  async function handleRideTrend(trendId: string) {
    if (!activeProfile) {
      router.push("/onboarding");
      return;
    }
    setRidingId(trendId);
    setActionError(null);
    try {
      const json = await postGenerateIdeas<{ ideas?: Array<{ id: string }> }>({
        profileId: activeProfile.id,
        profileSnapshot: activeProfile,
        mode: "ride_trend",
        trendId,
        targetCount: 1,
      });
      const firstId = json.ideas?.[0]?.id;
      if (firstId) {
        router.push(`/ideas/${firstId}`);
      } else {
        setActionError("لم تنجُ فكرة مناسبة من فلتر الجودة لهذا التريند.");
      }
    } catch (err) {
      setActionError(arabicGenerateError(err));
    } finally {
      setRidingId(null);
    }
  }

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="space-y-5">
        <div className="card p-5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
              <Flame className="w-6 h-6 text-[var(--accent)]" />
              <span>مستكشف التريندات والإشارات</span>
            </h1>
            <button
              type="button"
              onClick={loadTrends}
              className="p-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)]"
              title="تحديث القائمة"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            إشارات مجمعة من مصادر عامة (Google Trends، أخبار مصر، ويكيبيديا، يوتيوب) + فورمات وميمز
            محررة + روابط المستخدمين. لا ندّعي قراءة صفحة For You الشخصية لأي حساب.
          </p>
        </div>

        {/* User FYP Link Submission */}
        <form onSubmit={handleSubmitLink} className="card p-4 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-1.5">
            <Link2 className="w-4 h-4 text-[var(--accent)]" />
            <span>شفت تريند في الـ For You عندك؟ شارك اللينك هنا</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="url"
              required
              dir="ltr"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://www.youtube.com/shorts/... أو TikTok"
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm text-start"
            />
            <input
              type="text"
              value={linkNote}
              onChange={(e) => setLinkNote(e.target.value)}
              placeholder="ملاحظة قصيرة: إيه اللي عجبك فيه؟ (اختياري)"
              className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
            />
            <button
              type="submit"
              disabled={submittingLink}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold disabled:opacity-60"
            >
              {submittingLink ? "جاري الرصد..." : "أضف كإشارة تريند"}
            </button>
          </div>
          {linkFeedback && <p className="text-xs text-emerald-600">{linkFeedback}</p>}
        </form>

        {/* Trending sounds from analyzed/collected videos only */}
        <section className="card p-4 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-1.5">
            <Music className="w-4 h-4 text-[var(--accent)]" />
            <span>أصوات رايجة</span>
          </h2>
          {sounds.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              {soundsNote ?? "لسه مفيش أصوات مرصودة من فيديوهات محللة."}
            </p>
          ) : (
            <div className="space-y-2">
              {sounds.map((sound, i) => (
                <div key={i} className="card-muted p-3 text-sm flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold"><BidiText>{sound.name}</BidiText></p>
                    {sound.description && (
                      <p className="text-xs text-[var(--text-muted)]"><BidiText>{sound.description}</BidiText></p>
                    )}
                    <p className="text-xs text-[var(--text-muted)]">{sound.sources.join(" • ")}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--surface-muted)] text-xs font-bold">
                    {sound.count >= 2 ? `اتكرر ${sound.count} مرات` : "ظهر مرة واحدة"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Filters */}
        <div className="card p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute top-3 start-3 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في التريندات..."
              className="w-full ps-9 pe-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
          >
            <option value="">كل المراحل</option>
            <option value="emerging">صاعد في بدايته</option>
            <option value="rising">بيكبر بسرعة</option>
            <option value="peak">في ذروته</option>
            <option value="fading">بيهدأ</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
          >
            <option value="">كل الأنواع</option>
            <option value="topic">موضوع</option>
            <option value="format">فورمات</option>
            <option value="meme">ميم</option>
            <option value="event">حدث</option>
          </select>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
          >
            <option value="">كل المصادر</option>
            <option value="real">رصد حي من الويب فقط</option>
            <option value="manual">إضافات محررة يدوياً</option>
          </select>
        </div>

        {actionError && (
          <div className="p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">
            {actionError}
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="space-y-3">
            <div className="card p-6 h-32 animate-pulse" />
            <div className="card p-6 h-32 animate-pulse" />
          </div>
        ) : trends.length === 0 ? (
          <div className="card p-8 text-center space-y-2">
            <p className="font-bold">لا توجد تريندات مطابقة للفلاتر الحالية</p>
            <p className="text-xs text-[var(--text-muted)]">
              جرّب مسح البحث أو اطلب من المشرف تشغيل تحديث المصادر من لوحة الإدارة.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {trends.map((t) => {
              const stageInfo = STAGE_LABELS[t.stage] ?? STAGE_LABELS.emerging;
              const links = JSON.parse(t.sourceLinksJson || "[]") as Array<{
                sourceName?: string;
                url?: string | null;
                collectedAt?: string;
              }>;
              const breakdown = JSON.parse(t.scoreBreakdownJson || "{}");
              const meme = t.memeDetailsJson ? JSON.parse(t.memeDetailsJson) : null;
              const isUnverifiedMeme = meme?.verificationStatus === "unverified";

              return (
                <article key={t.id} className="card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={`px-2.5 py-1 rounded-full font-bold ${stageInfo.cls}`}>
                        {stageInfo.label}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-[var(--surface-muted)]">
                        {TYPE_LABELS[t.type] ?? t.type}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-full font-semibold ${
                          t.dataOrigin === "real"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                            : "bg-sky-500/10 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {t.dataOrigin === "real" ? "رصد حي موثق" : "تحرير يدوي"}
                      </span>
                      {isUnverifiedMeme && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/10 text-red-600 font-bold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          ميم غير مؤكد (محجوب عن الأفكار)
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-bold text-[var(--accent)]">
                      الدرجة: {Math.round(t.score)}/100 • الثقة: {Math.round(t.confidence * 100)}%
                    </div>
                  </div>

                  <div>
                    <h2 className="text-base sm:text-lg font-bold">
                      <BidiText>{t.title}</BidiText>
                    </h2>
                    <p className="text-sm text-[var(--text-muted)] mt-1 leading-relaxed">
                      <BidiText>{t.description}</BidiText>
                    </p>
                  </div>

                  {breakdown.explanationAr && (
                    <div className="card-muted p-2.5 text-xs text-[var(--text-muted)]">
                      <strong>لماذا حصل على هذه الدرجة:</strong> {breakdown.explanationAr}
                    </div>
                  )}

                  {meme && !isUnverifiedMeme && (
                    <div className="card-muted p-3 text-xs space-y-1">
                      <p>
                        <strong>تركيبة النكتة/الميم:</strong> {meme.jokeStructure}
                      </p>
                      <p>
                        <strong>استخدام مناسب:</strong> {meme.suitableUse} •{" "}
                        <strong>تجنب:</strong> {meme.badUse}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border)] text-xs">
                    <div className="text-[var(--text-muted)] flex flex-wrap items-center gap-2">
                      <span>
                        المصدر: <BidiText>{links[0]?.sourceName ?? "مصدر عام"}</BidiText>
                      </span>
                      <span>
                        • آخر رصد: {new Date(t.lastSeenAt).toLocaleString("ar-EG")}
                      </span>
                      {links[0]?.url && (
                        <a
                          href={links[0].url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
                        >
                          <span>الرابط</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={
                        ridingId === t.id ||
                        t.stage === "expired" ||
                        isUnverifiedMeme ||
                        t.requiresHumanReview === 1
                      }
                      onClick={() => handleRideTrend(t.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold disabled:opacity-40"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {ridingId === t.id
                          ? "جاري التكييف..."
                          : isUnverifiedMeme
                            ? "غير متاح (ميم غير مؤكد)"
                            : "اركب التريند لتخصصك"}
                      </span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
