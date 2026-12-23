"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { IdeaCard, IdeaRow } from "@/components/IdeaCard";
import { useSessionData } from "@/lib/use-session";

export default function SavedIdeasPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [statusTab, setStatusTab] = useState<"saved" | "filmed" | "new" | "rejected">("saved");
  const [ideas, setIdeas] = useState<IdeaRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/ideas?profileId=${encodeURIComponent(activeProfile.id)}&status=${statusTab}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok) setIdeas(json.ideas ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeProfile, statusTab]);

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

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="space-y-5">
        <div className="card p-5 space-y-2">
          <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
            <Bookmark className="w-6 h-6 text-[var(--accent)]" />
            <span>الأفكار المحفوظة والمصوّرة</span>
          </h1>
          <div className="flex flex-wrap gap-2 pt-2">
            {(
              [
                { id: "saved", label: "المحفوظة" },
                { id: "filmed", label: "تم تصويرها" },
                { id: "new", label: "الجديدة" },
                { id: "rejected", label: "المرفوضة" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border ${
                  statusTab === t.id
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--surface-muted)]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="card p-6 h-40 animate-pulse" />
        ) : ideas.length === 0 ? (
          <div className="card p-8 text-center text-sm text-[var(--text-muted)]">
            لا توجد أفكار في هذا القسم حالياً.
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
