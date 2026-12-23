"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Flame, RefreshCw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { IdeaCard, IdeaRow } from "@/components/IdeaCard";
import { useSessionData } from "@/lib/use-session";
import { BidiText } from "@/components/BidiText";
import { arabicGenerateError, postGenerateIdeas } from "@/lib/generate-client";
import { GenerateProgress } from "@/components/GenerateProgress";

export default function HomePage() {
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload } =
    useSessionData();

  const [ideas, setIdeas] = useState<IdeaRow[]>([]);
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [bannerNote, setBannerNote] = useState<string | null>(null);
  const [staleWarning, setStaleWarning] = useState<string | null>(null);
  const [aiEffectiveSource, setAiEffectiveSource] = useState<"user" | "server" | "mock" | null>(null);
  const [aiSelectedModel, setAiSelectedModel] = useState<string | null>(null);

  const loadIdeas = useCallback(async (profileId: string) => {
    setLoadingIdeas(true);
    try {
      const res = await fetch(`/api/ideas?profileId=${encodeURIComponent(profileId)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) {
        setIdeas(json.ideas ?? []);
      }
    } finally {
      setLoadingIdeas(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetch("/api/account/ai-settings", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.effectiveSource) setAiEffectiveSource(j.effectiveSource);
          if (j?.settings?.geminiModel) setAiSelectedModel(j.settings.geminiModel);
        })
        .catch(() => {});
    }
  }, [user]);

  useEffect(() => {
    if (activeProfile) {
      loadIdeas(activeProfile.id);
    }
  }, [activeProfile, loadIdeas]);

  async function handleGenerateIdeas() {
    if (!activeProfile) return;
    setGenerating(true);
    setGenError(null);
    setBannerNote(null);
    setStaleWarning(null);
    setProgressMsg("جاري تحليل التريندات المناسبة وتوليد مرشحات متعددة...");

    try {
      const json = await postGenerateIdeas<{
        staleDataWarning?: string | null;
        honestNote?: string | null;
      }>({
        profileId: activeProfile.id,
        profileSnapshot: activeProfile,
        mode: "suggest",
        targetCount: 3,
      });
      if (json.staleDataWarning) setStaleWarning(json.staleDataWarning);
      if (json.honestNote) setBannerNote(json.honestNote);
      await loadIdeas(activeProfile.id);
      setProgressMsg(null);
    } catch (err) {
      setGenError(arabicGenerateError(err));
      setProgressMsg(null);
    } finally {
      setGenerating(false);
    }
  }

  if (sessionLoading) {
    return (
      <AppShell user={null}>
        <div className="space-y-4">
          <div className="card p-6 animate-pulse h-32" />
          <div className="card p-6 animate-pulse h-48" />
        </div>
      </AppShell>
    );
  }

  if (sessionError) {
    return (
      <AppShell user={null}>
        <div className="card p-6 text-center space-y-3">
          <p className="text-red-600">{sessionError}</p>
          <button
            type="button"
            onClick={reload}
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            إعادة المحاولة
          </button>
        </div>
      </AppShell>
    );
  }

  if (!user) {
    return (
      <AppShell user={null}>
        <div className="max-w-3xl mx-auto py-8 space-y-6">
          <section className="card p-6 sm:p-10 space-y-4 text-center">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent-strong)] text-xs font-bold">
              <Flame className="w-4 h-4" />
              <span>محرك أفكار الفيديو القصير (TikTok • Reels • Shorts)</span>
            </div>
            <h1 className="text-2xl sm:text-4xl font-extrabold leading-tight">
              اعرف تصوّر إيه النهارده، ليه، وإزاي تصوّره ثانية بثانية
            </h1>
            <p className="text-sm sm:text-base text-[var(--text-muted)] max-w-xl mx-auto leading-relaxed">
              من غير ما نألف تريندات وهمية أو نبيعلك وعود فيروسية. بنجمع إشارات حقيقية من الويب
              والمصادر المتاحة، ونفلترها على قد معداتك ولهجتك وتخصصك.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href="/signup"
                className="px-6 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold"
              >
                ابدأ حساب جديد مجاناً
              </Link>
              <Link
                href="/login"
                className="px-6 py-3 rounded-xl border border-[var(--border)] font-bold hover:bg-[var(--surface-muted)]"
              >
                تسجيل الدخول
              </Link>
            </div>
          </section>
        </div>
      </AppShell>
    );
  }

  if (!activeProfile) {
    return (
      <AppShell user={user} profiles={profiles}>
        <div className="max-w-xl mx-auto card p-6 text-center space-y-4">
          <h1 className="text-xl font-extrabold">أهلاً <BidiText>{user.displayName}</BidiText>!</h1>
          <p className="text-sm text-[var(--text-muted)]">
            لسه ماعملتش ملف لقناتك أو مشروعك. خلّص الإعداد في أقل من دقيقتين عشان نطلعلك أفكار
            مظبوطة على مقاسك.
          </p>
          <Link
            href="/onboarding"
            className="inline-block px-6 py-3 rounded-xl bg-[var(--accent)] text-white font-bold"
          >
            ابدأ الإعداد الآن
          </Link>
        </div>
      </AppShell>
    );
  }

  const hasMockIdeas = ideas.some((i) => i.dataOrigin === "mock_ai");

  return (
    <AppShell
      user={user}
      profiles={profiles}
      onProfileSwitched={() => {
        reload();
      }}
    >
      <div className="space-y-5">
        {/* Hero / Active Profile Controls */}
        <section className="card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-[var(--text-muted)]">
              الملف النشط: <strong className="text-[var(--text)]"><BidiText>{activeProfile.name}</BidiText></strong> •{" "}
              <BidiText>{activeProfile.niche}</BidiText>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold">أفكار النهارده الجاهزة للتصوير</h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">
              فكرة واحدة 9:16 + تكييف لكل منصة + خطافات وسيناريو بالثانية.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={handleGenerateIdeas}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold text-sm transition disabled:opacity-60"
            >
              {generating ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{generating ? "جاري التوليد..." : "هات ٣ أفكار جديدة"}</span>
            </button>
            <Link
              href="/studio"
              className="px-4 py-3 rounded-xl border border-[var(--border)] text-sm font-semibold hover:bg-[var(--surface-muted)]"
            >
              عندي فكرة / رابط
            </Link>
          </div>
        </section>

        {/* Honest provenance & stale warnings */}
        {aiEffectiveSource === "user" && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
            <span>
              التوليد الحي مفعّل بمفتاحك الخاص (Gemini •{" "}
              <code dir="ltr" className="font-mono font-bold">
                {aiSelectedModel}
              </code>
              ).
            </span>
            <Link href="/settings#gemini-settings" className="font-bold underline">
              تغيير الموديل أو المفتاح
            </Link>
          </div>
        )}

        {(aiEffectiveSource === "mock" || (aiEffectiveSource === null && hasMockIdeas)) && (
          <div className="p-3.5 rounded-xl bg-[var(--amber-soft)] text-[var(--amber-text)] text-xs sm:text-sm flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>أفكار تجريبية (Mock AI):</strong> دي أفكار تجريبية من محرك المحاكاة
              لعدم إضافة مفتاح ذكاء اصطناعي. يمكنك{" "}
              <Link href="/settings#gemini-settings" className="font-bold underline">
                إضافة مفتاح Gemini API الخاص بك واختيار الموديل من الإعدادات
              </Link>{" "}
              لتفعيل التوليد الحي فوراً.
            </div>
          </div>
        )}

        {staleWarning && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm">
            {staleWarning}
          </div>
        )}

        {bannerNote && (
          <div className="p-3.5 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] text-sm">
            {bannerNote}
          </div>
        )}

        {generating && <GenerateProgress />}

        {genError && (
          <div className="card p-4 border-red-500/40 bg-red-500/10 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-red-700 dark:text-red-300">{genError}</span>
            <button
              type="button"
              onClick={handleGenerateIdeas}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white font-bold text-xs"
            >
              إعادة المحاولة بدون فقد المدخلات
            </button>
          </div>
        )}

        {/* Ideas Grid */}
        {loadingIdeas ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card p-5 h-52 animate-pulse" />
            <div className="card p-5 h-52 animate-pulse" />
          </div>
        ) : ideas.length === 0 ? (
          <div className="card p-8 text-center space-y-3">
            <p className="text-base font-bold">مفيش أفكار متولدة للملف ده لسه</p>
            <p className="text-sm text-[var(--text-muted)]">
              اضغط «هات ٣ أفكار جديدة» عشان نفلتر التريندات الحالية ونجهزلك خطط تصوير مفصلة.
            </p>
            <button
              type="button"
              onClick={handleGenerateIdeas}
              className="px-5 py-2.5 rounded-xl bg-[var(--accent)] text-white font-bold text-sm"
            >
              توليد أول ٣ أفكار الآن
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ideas.map((idea) => (
              <IdeaCard key={idea.id} idea={idea} />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
