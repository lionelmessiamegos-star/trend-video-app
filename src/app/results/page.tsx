"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BarChart3, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useSessionData } from "@/lib/use-session";
import { BidiText } from "@/components/BidiText";

interface IdeaOption {
  id: string;
  title: string;
}

interface ResultRow {
  id: string;
  ideaId: string;
  platform: string;
  views: number;
  completionRate: number | null;
  likes: number;
  shares: number;
  saves: number;
  comments: number;
  follows: number;
  recordedAt: number;
}

interface InsightsSummary {
  sampleSize: number;
  minSampleRequired: number;
  hasEnoughData: boolean;
  messageAr: string;
  avgViews: number | null;
  avgCompletionRate: number | null;
  bestPlatform: { platform: string; sampleCount: number; avgViews: number } | null;
  highSaveShareRate: number | null;
}

export default function ResultsPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [ideas, setIdeas] = useState<IdeaOption[]>([]);
  const [results, setResults] = useState<ResultRow[]>([]);
  const [insights, setInsights] = useState<InsightsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [ideaId, setIdeaId] = useState("");
  const [platform, setPlatform] = useState<
    "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels"
  >("tiktok");
  const [views, setViews] = useState("1500");
  const [completionRate, setCompletionRate] = useState("58");
  const [shares, setShares] = useState("24");
  const [saves, setSaves] = useState("35");
  const [likes, setLikes] = useState("110");
  const [follows, setFollows] = useState("12");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    try {
      const [resIdeas, resStats] = await Promise.all([
        fetch(`/api/ideas?profileId=${encodeURIComponent(activeProfile.id)}`, {
          cache: "no-store",
        }),
        fetch(`/api/results?profileId=${encodeURIComponent(activeProfile.id)}`, {
          cache: "no-store",
        }),
      ]);
      const ideasJson = await resIdeas.json();
      const statsJson = await resStats.json();
      const list = ideasJson.ideas ?? [];
      setIdeas(list);
      if (list[0] && !ideaId) setIdeaId(list[0].id);
      setResults(statsJson.results ?? []);
      setInsights(statsJson.insights ?? null);
    } finally {
      setLoading(false);
    }
  }, [activeProfile, ideaId]);

  useEffect(() => {
    if (!sessionLoading && user && activeProfile) load();
  }, [sessionLoading, user, activeProfile, load]);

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!ideaId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/results", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ideaId,
          platform,
          views: Number(views) || 0,
          completionRate: completionRate ? Number(completionRate) : undefined,
          likes: Number(likes) || 0,
          shares: Number(shares) || 0,
          saves: Number(saves) || 0,
          follows: Number(follows) || 0,
        }),
      });
      if (res.ok) await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="space-y-5">
        <div className="card p-5 space-y-2">
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <TrendingUp className="w-6 h-6 text-[var(--accent)]" />
            <span>نتائج الفيديوهات والتعلم</span>
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            سجّل أرقام الفيديوهات اللي نشرتها عشان نظبط الاقتراحات الجاية. لا نبني استنتاجات على
            فيديو واحد!
          </p>
        </div>

        {/* Insights Card (Sample-size gated) */}
        {insights && (
          <section className="card p-5 space-y-3 border-s-4 border-s-[var(--accent)]">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[var(--accent)]" />
                <span>ملخص المؤشرات (حجم العينة: n = {insights.sampleSize})</span>
              </h2>
            </div>
            <p className="text-sm text-[var(--text-muted)]">{insights.messageAr}</p>
            {insights.hasEnoughData && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="card-muted p-3">
                  <div className="text-xs text-[var(--text-muted)]">متوسط المشاهدات</div>
                  <div className="text-lg font-extrabold">{insights.avgViews?.toLocaleString("en-US")}</div>
                </div>
                <div className="card-muted p-3">
                  <div className="text-xs text-[var(--text-muted)]">متوسط الإكمال</div>
                  <div className="text-lg font-extrabold">
                    {insights.avgCompletionRate !== null ? `${insights.avgCompletionRate}%` : "—"}
                  </div>
                </div>
                <div className="card-muted p-3">
                  <div className="text-xs text-[var(--text-muted)]">معدل الحفظ + المشاركة</div>
                  <div className="text-lg font-extrabold">{insights.highSaveShareRate}%</div>
                </div>
                <div className="card-muted p-3">
                  <div className="text-xs text-[var(--text-muted)]">أقوى منصة حالياً</div>
                  <div className="text-sm font-extrabold">
                    {insights.bestPlatform?.platform} (n={insights.bestPlatform?.sampleCount})
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Log Result Form */}
        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <h2 className="font-bold text-base">تسجيل نتيجة فيديو منشور</h2>
          {ideas.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              ولّد فكرة أولاً من الصفحة الرئيسية عشان تربط بها النتائج.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">الفكرة</label>
                  <select
                    value={ideaId}
                    onChange={(e) => setIdeaId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  >
                    {ideas.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">المنصة</label>
                  <select
                    value={platform}
                    onChange={(e) =>
                      setPlatform(
                        e.target.value as
                          | "tiktok"
                          | "instagram_reels"
                          | "youtube_shorts"
                          | "facebook_reels"
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  >
                    <option value="tiktok">تيك توك</option>
                    <option value="instagram_reels">إنستجرام ريلز</option>
                    <option value="youtube_shorts">يوتيوب شورتس</option>
                    <option value="facebook_reels">فيسبوك ريلز</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">المشاهدات</label>
                  <input
                    type="number"
                    min={0}
                    value={views}
                    onChange={(e) => setViews(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">نسبة الإكمال %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={completionRate}
                    onChange={(e) => setCompletionRate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">الإعجابات</label>
                  <input
                    type="number"
                    min={0}
                    value={likes}
                    onChange={(e) => setLikes(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">المشاركات (Shares)</label>
                  <input
                    type="number"
                    min={0}
                    value={shares}
                    onChange={(e) => setShares(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">الحفظ (Saves)</label>
                  <input
                    type="number"
                    min={0}
                    value={saves}
                    onChange={(e) => setSaves(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">متابعين جدد</label>
                  <input
                    type="number"
                    min={0}
                    value={follows}
                    onChange={(e) => setFollows(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-[var(--accent)] text-white font-bold text-sm"
              >
                {saving ? "جاري الحفظ..." : "حفظ النتيجة"}
              </button>
            </>
          )}
        </form>

        {/* Results Table */}
        {!loading && results.length > 0 && (
          <div className="card p-5 space-y-3">
            <h2 className="font-bold text-base">السجل السابق ({results.length})</h2>
            <div className="space-y-2">
              {results.map((r) => (
                <div
                  key={r.id}
                  className="card-muted p-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <div>
                    <strong className="text-[var(--accent)]">{r.platform}</strong> •{" "}
                    <BidiText>{r.views.toLocaleString("en-US")}</BidiText> مشاهدة
                  </div>
                  <div className="text-[var(--text-muted)]">
                    إكمال: {r.completionRate ?? "—"}% • مشاركة: {r.shares} • حفظ: {r.saves} • متابعين: +
                    {r.follows}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
