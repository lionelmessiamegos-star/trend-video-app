"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  X,
} from "lucide-react";
import { BidiText } from "@/components/BidiText";
import { useSessionData } from "@/lib/use-session";

interface ShotItem {
  secondRange: string;
  shotType: string;
  visualAction: string;
  spokenLine: string;
  onScreenText: string;
}

export default function FilmingModePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [title, setTitle] = useState("");
  const [shots, setShots] = useState<ShotItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [completedShots, setCompletedShots] = useState<Set<number>>(new Set());
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [markedFilmed, setMarkedFilmed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/ideas/${params.id}`, { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setTitle(json.idea.title);
        setShots(JSON.parse(json.idea.shotListJson || "[]"));
        setMarkedFilmed(json.idea.status === "filmed");
      }
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    if (!sessionLoading && user) load();
  }, [sessionLoading, user, load]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    if (!sessionLoading && !sessionError && !user) {
      router.replace("/login");
    }
  }, [sessionLoading, sessionError, user, router]);

  if (sessionError) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-slate-950 text-white">
        <div className="max-w-sm w-full p-6 rounded-2xl bg-slate-900 border border-slate-700 text-center space-y-3">
          <p className="text-red-400 text-sm">{sessionError}</p>
          <button
            type="button"
            onClick={reloadSession}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!sessionLoading && !user) {
    return null;
  }

  const currentShot = shots[currentIdx];

  async function finishVideo() {
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ideaId: params.id, action: "filmed" }),
    });
    setMarkedFilmed(true);
    router.push(`/ideas/${params.id}`);
  }

  function toggleShotDone() {
    setCompletedShots((prev) => {
      const next = new Set(prev);
      if (next.has(currentIdx)) next.delete(currentIdx);
      else next.add(currentIdx);
      return next;
    });
  }

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-50 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 max-w-2xl w-full mx-auto">
        <Link
          href={`/ideas/${params.id}`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-semibold"
        >
          <X className="w-4 h-4" />
          <span>خروج من التصوير</span>
        </Link>

        <div className="flex items-center gap-2">
          <span className="font-mono text-sm px-3 py-1 rounded-lg bg-slate-800">
            {String(Math.floor(seconds / 60)).padStart(2, "0")}:
            {String(seconds % 60).padStart(2, "0")}
          </span>
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            aria-label="تشغيل أو إيقاف المؤقت"
            className="p-2 rounded-lg bg-teal-600 text-white"
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setSeconds(0);
            }}
            aria-label="تصفير المؤقت"
            className="p-2 rounded-lg bg-slate-800"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Single-Shot Teleprompter Card */}
      <div className="max-w-2xl w-full mx-auto my-6 flex-1 flex flex-col justify-center">
        {loading ? (
          <div className="rounded-2xl bg-slate-900 p-8 text-center">جاري تجهيز اللقطات...</div>
        ) : !currentShot ? (
          <div className="rounded-2xl bg-slate-900 p-8 text-center">لا توجد لقطات مسجلة.</div>
        ) : (
          <div className="rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="truncate max-w-[65%]">
                <BidiText>{title}</BidiText>
              </span>
              <span className="font-bold text-teal-400">
                لقطة {currentIdx + 1} من {shots.length}
              </span>
            </div>

            {/* Progress bar */}
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-teal-500 transition-all"
                style={{ width: `${((currentIdx + 1) / shots.length) * 100}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-teal-600 text-white text-xs font-extrabold">
                <BidiText>{currentShot.secondRange}</BidiText>
              </span>
              <span className="px-3 py-1 rounded-full bg-slate-800 text-slate-200 text-xs">
                <BidiText>{currentShot.shotType}</BidiText>
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs uppercase text-slate-400 font-bold">الحركة والكادر</div>
              <p className="text-base sm:text-lg text-slate-200 leading-relaxed">
                <BidiText>{currentShot.visualAction}</BidiText>
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-slate-950 border border-teal-500/40 space-y-2">
              <div className="text-xs text-teal-400 font-bold">الكلام المطلوب قوله الآن:</div>
              <p className="text-xl sm:text-2xl font-bold leading-relaxed text-white">
                «<BidiText>{currentShot.spokenLine}</BidiText>»
              </p>
            </div>

            {currentShot.onScreenText && (
              <div className="text-sm text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
                <strong>النص على الشاشة:</strong> <BidiText>{currentShot.onScreenText}</BidiText>
              </div>
            )}

            <button
              type="button"
              onClick={toggleShotDone}
              className={`w-full py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition ${
                completedShots.has(currentIdx)
                  ? "bg-emerald-600 text-white"
                  : "bg-slate-800 text-slate-200 hover:bg-slate-700"
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {completedShots.has(currentIdx) ? "تم تصوير هذه اللقطة ✓" : "علّم اللقطة كتمت"}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="max-w-2xl w-full mx-auto flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={currentIdx === 0}
          onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-800 font-bold text-sm disabled:opacity-40"
        >
          <ArrowRight className="w-4 h-4" />
          <span>اللقطة السابقة</span>
        </button>

        {currentIdx < shots.length - 1 ? (
          <button
            type="button"
            onClick={() => setCurrentIdx((i) => Math.min(shots.length - 1, i + 1))}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-teal-600 text-white font-bold text-sm"
          >
            <span>اللقطة التالية</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={finishVideo}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{markedFilmed ? "رجوع للفكرة ✓" : "خلصت التصوير!"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
