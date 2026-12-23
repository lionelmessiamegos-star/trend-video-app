"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Bookmark,
  CalendarPlus,
  CheckCircle2,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { FullIdeaRecord, IdeaDetailView } from "@/components/IdeaDetailView";
import { useSessionData } from "@/lib/use-session";

const REJECT_REASONS = [
  "صعبة في التصوير بمعداتي",
  "مش مناسبة لأسلوب قناتي",
  "فكرة مكررة أو قديمة",
  "التريند غير مناسب لجمهوري",
  "سبب آخر",
];

export default function IdeaDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, profiles, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [idea, setIdea] = useState<FullIdeaRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState(REJECT_REASONS[0]);
  const [scheduleDate, setScheduleDate] = useState(() => new Date().toISOString().slice(0, 10));

  const loadIdea = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/ideas/${params.id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر تحميل الفكرة");
      setIdea(json.idea);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (!sessionLoading && user) {
      loadIdea();
    }
  }, [sessionLoading, user, loadIdea]);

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

  async function sendFeedback(action: "like" | "save" | "filmed" | "reject") {
    if (!idea) return;
    setActionMsg(null);
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ideaId: idea.id,
        action,
        rejectReason: action === "reject" ? rejectReason : undefined,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setActionMsg(json.error || "تعذر الحفظ");
      return;
    }
    const labels: Record<string, string> = {
      like: "تم تسجيل إعجابك بالفكرة — هنتعلم ده في الاقتراحات الجاية.",
      save: "تم حفظ الفكرة في المحفوظات.",
      filmed: "عاش! تم تعليم الفكرة كـ «تم التصوير». تقدر تسجل نتائجها لاحقاً.",
      reject: "تم استبعاد الفكرة وتسجيل السبب عشان ميتكررش.",
    };
    setActionMsg(labels[action]);
    setShowRejectBox(false);
    await loadIdea();
  }

  async function addToCalendar() {
    if (!idea) return;
    const res = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId: idea.profileId,
        ideaId: idea.id,
        title: idea.title,
        scheduledDate: scheduleDate,
      }),
    });
    if (res.ok) {
      setActionMsg(`تمت جدولة الفكرة في التقويم يوم ${scheduleDate}`);
    }
  }

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--accent)]"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع لأفكار اليوم</span>
        </Link>

        {loading ? (
          <div className="card p-8 animate-pulse h-64" />
        ) : error || !idea ? (
          <div className="card p-6 text-center space-y-3">
            <p className="text-red-600">{error || "الفكرة غير موجودة"}</p>
            <button
              type="button"
              onClick={loadIdea}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : (
          <IdeaDetailView
            idea={idea}
            extraActions={
              <div className="space-y-3 border-t border-[var(--border)] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => sendFeedback("like")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-semibold"
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>عجبتني</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => sendFeedback("save")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border)] hover:bg-[var(--surface-muted)] text-xs font-semibold"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{idea.status === "saved" ? "محفوظة ✓" : "احفظها"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => sendFeedback("filmed")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{idea.status === "filmed" ? "اتصورت ✓" : "تم التصوير"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowRejectBox((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/30 text-red-600 hover:bg-red-500/10 text-xs font-semibold"
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                    <span>رفض مع سبب</span>
                  </button>

                  <div className="flex items-center gap-1.5 ms-auto">
                    <input
                      type="date"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-xs"
                    />
                    <button
                      type="button"
                      onClick={addToCalendar}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-xs font-semibold hover:border-[var(--accent)]"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>جدولها</span>
                    </button>
                  </div>
                </div>

                {showRejectBox && (
                  <div className="card-muted p-3 flex flex-wrap items-center gap-2">
                    <select
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs flex-1"
                    >
                      {REJECT_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => sendFeedback("reject")}
                      className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
                    >
                      تأكيد الرفض
                    </button>
                  </div>
                )}

                {actionMsg && (
                  <p className="text-xs font-semibold text-[var(--accent)]">{actionMsg}</p>
                )}
              </div>
            }
          />
        )}
      </div>
    </AppShell>
  );
}
