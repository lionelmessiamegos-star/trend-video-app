"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Clapperboard, Lightbulb, Link2, Music, RefreshCw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { IdeaCard, IdeaRow } from "@/components/IdeaCard";
import { useSessionData } from "@/lib/use-session";
import { arabicGenerateError, postGenerateIdeas } from "@/lib/generate-client";
import { GenerateProgress } from "@/components/GenerateProgress";

export default function StudioPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [tab, setTab] = useState<"improve" | "pasted_link" | "content_week" | "analyze_video">("improve");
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

          <button
            type="button"
            onClick={() => setTab("analyze_video")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border ${
              tab === "analyze_video"
                ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                : "border-[var(--border)] bg-[var(--surface)]"
            }`}
          >
            <Clapperboard className="w-4 h-4" />
            <span>حلّل فيديو</span>
          </button>
        </div>

        {tab === "analyze_video" ? (
          <VideoAnalysisPanel profileId={activeProfile?.id} profileSnapshot={activeProfile} />
        ) : (
        <>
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
        </>
        )}
      </div>
    </AppShell>
  );
}

interface VideoAnalysisResult {
  summary: string;
  transcript: Array<{ startSec: number; endSec: number; text: string }>;
  spokenHook: string;
  deliveryTone: string;
  speakingSpeed: string;
  pauses: Array<{ atSec: number; durationSec: number; note: string }>;
  music: { present: boolean; soundName: string; description: string; genreAndMood: string; startsAtSec: number; volumeVsVoice: string };
  soundEffects: Array<{ atSecond: number; description: string }>;
  syncWithCuts: string;
  structureNotes: string;
  reusablePattern: string;
}

function VideoAnalysisPanel({ profileId, profileSnapshot }: { profileId?: string; profileSnapshot?: unknown }) {
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [phase, setPhase] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VideoAnalysisResult | null>(null);
  const busy = phase !== null;

  async function analyze(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !profileId) return;
    setError(null);
    setResult(null);
    setPct(0);
    try {
      setPhase("جاري تجهيز الرفع...");
      const startRes = await fetch("/api/video-analyses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          profileSnapshot,
          fileName: file.name,
          mimeType: file.type || "video/mp4",
          sizeBytes: file.size,
        }),
      });
      const startJson = await startRes.json();
      if (!startRes.ok) throw new Error(startJson.error || "تعذر بدء الرفع");
      const chunkSize: number = startJson.chunkSize || 3 * 1024 * 1024;
      // Chunked upload: each request stays under Vercel's body cap, and
      // the Gemini key never reaches the browser.
      for (let offset = 0; offset < file.size; offset += chunkSize) {
        setPhase("جاري رفع الفيديو على دفعات...");
        const res = await fetch(`/api/video-analyses/${startJson.id}/chunk?offset=${offset}`, {
          method: "POST",
          body: file.slice(offset, offset + chunkSize),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "تعذر رفع جزء من الفيديو");
        setPct(Math.round((json.uploadedBytes / file.size) * 100));
      }
      setPhase("Gemini بيشوف ويسمع الفيديو دلوقتي...");
      const res = await fetch(`/api/video-analyses/${startJson.id}/analyze`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر تحليل الفيديو");
      setResult(json.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setPhase(null);
    }
  }

  async function analyzeLink(e: React.FormEvent) {
    e.preventDefault();
    if (!link.trim() || !profileId) return;
    setError(null);
    setResult(null);
    setPhase("بنجيب الفيديو من الرابط وGemini بيشوفه ويسمعه...");
    try {
      const res = await fetch("/api/video-analyses/from-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileId, profileSnapshot, url: link.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر تحليل الفيديو من الرابط");
      setResult(json.analysis);
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ غير متوقع");
    } finally {
      setPhase(null);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={analyzeLink} className="card p-5 space-y-4">
        <div>
          <label className="block text-sm font-bold mb-1.5" htmlFor="studio-video-link">
            أو الصق رابط الفيديو (YouTube / Shorts أو رابط مباشر):
          </label>
          <input
            id="studio-video-link"
            type="url"
            dir="ltr"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-start"
          />
          <p className="text-xs text-[var(--text-muted)] mt-1.5">
            روابط YouTube بتتحلل صوت وصورة على طول. روابط منصات تانية بنحاول نوصل لملف الفيديو منها، ولو المنصة قافلاه هنقولك ترفعه كملف.
          </p>
        </div>
        <button
          type="submit"
          disabled={busy || !link.trim()}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold text-sm disabled:opacity-60"
        >
          {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
          <span>{phase ?? "حلّل الفيديو من الرابط"}</span>
        </button>
        {error && (
          <div className="p-3.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">{error}</div>
        )}
      </form>

      <form onSubmit={analyze} className="card p-5 space-y-4">
        <div>
          <label className="block text-sm font-bold mb-1.5" htmlFor="studio-video-file">
            ارفع فيديو (بالصوت) وهنسمعه ونشوفه:
          </label>
          <input
            id="studio-video-file"
            type="file"
            required
            accept="video/mp4,video/quicktime,video/webm,audio/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
          />
          <p className="text-xs text-[var(--text-muted)] mt-1.5">
            الرفع بيتم على دفعات صغيرة، والتحليل بمفتاح Gemini بتاعك من الإعدادات، والملف بيتمسح من عند Gemini بعد التحليل.
          </p>
        </div>
        <button
          type="submit"
          disabled={busy || !file}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold text-sm disabled:opacity-60"
        >
          {busy && <RefreshCw className="w-4 h-4 animate-spin" />}
          <span>{phase ?? "حلّل الفيديو صوت وصورة"}</span>
        </button>
        {busy && pct > 0 && pct < 100 && (
          <div className="h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
            <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">{error}</div>
        )}
      </form>

      {result && (
        <section className="card p-5 space-y-3 text-sm">
          <h2 className="font-bold text-base flex items-center gap-2">
            <Music className="w-4 h-4 text-[var(--accent)]" />
            <span>نتيجة تحليل الصوت</span>
          </h2>
          <p>{result.summary}</p>
          {result.spokenHook && <p><strong>الخطاف المنطوق:</strong> «{result.spokenHook}»</p>}
          <p><strong>نبرة الإلقاء:</strong> {result.deliveryTone} • <strong>السرعة:</strong> {result.speakingSpeed}</p>
          <div>
            <strong>الكلام بالتوقيت:</strong>
            {result.transcript.length === 0 ? (
              <p className="text-[var(--text-muted)]">مفيش كلام منطوق في الفيديو.</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {result.transcript.map((t, i) => (
                  <li key={i} className="card-muted p-2">
                    <span className="font-bold" dir="ltr">{t.startSec}-{t.endSec}s</span> {t.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p>
            <strong>الموسيقى:</strong>{" "}
            {result.music.present
              ? `${result.music.soundName || result.music.description} (${result.music.genreAndMood}) من الثانية ${result.music.startsAtSec}، ${result.music.volumeVsVoice}`
              : "مفيش موسيقى ملحوظة."}
          </p>
          {result.soundEffects.length > 0 && (
            <p>
              <strong>المؤثرات:</strong>{" "}
              {result.soundEffects.map((e) => `${e.atSecond}ث: ${e.description}`).join(" • ")}
            </p>
          )}
          {result.pauses.length > 0 && (
            <p>
              <strong>الوقفات:</strong>{" "}
              {result.pauses.map((p) => `${p.atSec}ث (${p.durationSec}ث) ${p.note}`).join(" • ")}
            </p>
          )}
          <p><strong>التزامن مع القطعات:</strong> {result.syncWithCuts}</p>
          <p><strong>بنية قابلة لإعادة الاستخدام:</strong> {result.reusablePattern}</p>
        </section>
      )}
    </div>
  );
}
