"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Lightbulb, Link2, RefreshCw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { IdeaCard, IdeaRow } from "@/components/IdeaCard";
import { useSessionData } from "@/lib/use-session";
import { arabicGenerateError, postGenerateIdeas } from "@/lib/generate-client";
import { GenerateProgress } from "@/components/GenerateProgress";

export default function StudioPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [tab, setTab] = useState<"improve" | "pasted_link" | "content_week">("improve");
  const [ideaInput, setIdeaInput] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [honestNote, setHonestNote] = useState<string | null>(null);
  const [results, setResults] = useState<IdeaRow[]>([]);
  const [calendarSavedMsg, setCalendarSavedMsg] = useState<string | null>(null);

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

  async function runMode(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile) {
      router.push("/onboarding");
      return;
    }
    setRunning(true);
    setError(null);
    setHonestNote(null);
    setCalendarSavedMsg(null);

    try {
      const json = await postGenerateIdeas<{
        ideas?: IdeaRow[];
        honestNote?: string | null;
      }>({
        profileId: activeProfile.id,
        profileSnapshot: activeProfile,
        mode: tab,
        userIdeaText: tab === "improve" ? ideaInput : undefined,
        pastedUrl: tab === "pasted_link" ? urlInput : undefined,
      });
      setResults(json.ideas ?? []);
      setHonestNote(json.honestNote ?? null);
    } catch (err) {
      setError(arabicGenerateError(err));
    } finally {
      setRunning(false);
    }
  }

  async function addWeekToCalendar() {
    if (!activeProfile || results.length === 0) return;
    const today = new Date();
    const items = results.map((idea, idx) => {
      const d = new Date(today.getTime() + idx * 24 * 3600_000);
      return {
        profileId: activeProfile.id,
        profileSnapshot: activeProfile,
        ideaId: idea.id,
        title: idea.title,
        scheduledDate: d.toISOString().slice(0, 10),
      };
    });
    const res = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    if (res.ok) {
      setCalendarSavedMsg("تمت جدولة الـ 7 أيام في التقويم بنجاح!");
    }
  }

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="space-y-5">
        <div className="card p-5 space-y-2">
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <Lightbulb className="w-6 h-6 text-[var(--accent)]" />
            <span>استوديو الأفكار — طوّر فكرتك أو حلل رابطاً</span>
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            اختار الوضع المناسب: نقد وتطوير فكرة في دماغك، تحليل بنية فيديو من رابط بدون سرقة
            النص، أو خطة أسبوع كامل.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("improve")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border ${
              tab === "improve"
                ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>طوّر فكرتي</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("pasted_link")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border ${
              tab === "pasted_link"
                ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <Link2 className="w-4 h-4" />
            <span>لصقت رابط فيديو</span>
          </button>

          <button
            type="button"
            onClick={() => setTab("content_week")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border ${
              tab === "content_week"
                ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>خطة أسبوع (7 أيام)</span>
          </button>
        </div>

        {/* Input Form */}
        <form onSubmit={runMode} className="card p-5 space-y-4">
          {tab === "improve" && (
            <div>
              <label className="block text-sm font-bold mb-1.5" htmlFor="studio-idea-text">
                احكيلنا فكرتك الخام (حتى لو سطرين):
              </label>
              <textarea
                id="studio-idea-text"
                required
                rows={4}
                value={ideaInput}
                onChange={(e) => setIdeaInput(e.target.value)}
                placeholder="مثال: عايز أعمل فيديو عن الفرق بين القهوة التركي والإسبريسو للناس اللي بتذاكر بالليل..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
              />
            </div>
          )}

          {tab === "pasted_link" && (
            <div>
              <label className="block text-sm font-bold mb-1.5" htmlFor="studio-pasted-url">
                الصق رابط فيديو عجبك (YouTube Shorts / TikTok):
              </label>
              <input
                id="studio-pasted-url"
                type="url"
                required
                dir="ltr"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-start"
              />
              <p className="text-xs text-[var(--text-muted)] mt-1.5">
                سنقرأ البيانات المتاحة قانونياً فقط ونحلل البنية الإيقاعية لنقترح عليك نسخة
                أصلية 100% لتخصصك بدون نسخ أي كلام.
              </p>
            </div>
          )}

          {tab === "content_week" && (
            <p className="text-sm text-[var(--text-muted)]">
              هنجهزلك خطة متوازنة لمدة 7 أيام مناسبة لملفك ({activeProfile?.niche}) تجمع بين القيمة
              والتفاعل والتريندات المتاحة.
            </p>
          )}

          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold text-sm disabled:opacity-60"
          >
            {running && <RefreshCw className="w-4 h-4 animate-spin" />}
            <span>
              {running
                ? "جاري التحليل والتطوير..."
                : tab === "improve"
                  ? "انقدها وطوّر نسختين أقوى"
                  : tab === "pasted_link"
                    ? "حلل البنية واقترح نسخة أصلية"
                    : "ولّد خطة 7 أيام كاملة"}
            </span>
          </button>
        </form>

        {running && <GenerateProgress />}

        {error && (
          <div className="p-3.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {honestNote && (
          <div className="card p-4 border-s-4 border-s-[var(--accent)] text-sm">
            <strong>ملاحظة المخرج الصريحة:</strong> {honestNote}
          </div>
        )}

        {tab === "content_week" && results.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 card p-4">
            <span className="text-sm font-bold">جاهز تضيف خطة الـ {results.length} أيام للتقويم؟</span>
            <button
              type="button"
              onClick={addWeekToCalendar}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
            >
              جدولة الأسبوع في التقويم
            </button>
            {calendarSavedMsg && (
              <span className="text-xs text-emerald-600 font-bold w-full">{calendarSavedMsg}</span>
            )}
          </div>
        )}

        {results.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {results.map((idea) => (
              <IdeaCard key={idea.id} idea={idea} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
