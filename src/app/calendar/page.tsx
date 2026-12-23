"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BidiText } from "@/components/BidiText";
import { useSessionData } from "@/lib/use-session";

interface CalendarRow {
  id: string;
  ideaId: string | null;
  title: string;
  scheduledDate: string;
  platform: string | null;
  status: "planned" | "filmed" | "published";
}

export default function CalendarPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading: sessionLoading, error: sessionError, reload: reloadSession } = useSessionData();

  const [items, setItems] = useState<CalendarRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    if (!activeProfile) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/calendar?profileId=${encodeURIComponent(activeProfile.id)}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (res.ok) setItems(json.items ?? []);
    } finally {
      setLoading(false);
    }
  }, [activeProfile]);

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

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!activeProfile || !newTitle.trim()) return;
    await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileId: activeProfile.id,
        profileSnapshot: activeProfile,
        title: newTitle.trim(),
        scheduledDate: newDate,
      }),
    });
    setNewTitle("");
    await load();
  }

  async function updateStatus(id: string, status: "planned" | "filmed" | "published") {
    await fetch(`/api/calendar/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await load();
  }

  async function removeItem(id: string) {
    await fetch(`/api/calendar/${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <AppShell user={user} profiles={profiles}>
      <div className="space-y-5">
        <div className="card p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
              <CalendarDays className="w-6 h-6 text-[var(--accent)]" />
              <span>تقويم المحتوى</span>
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">
              رتّب أيام التصوير والنشر أو ولّد خطة 7 أيام من الاستوديو.
            </p>
          </div>
          <Link
            href="/studio"
            className="px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
          >
            توليد خطة أسبوع
          </Link>
        </div>

        <form onSubmit={handleAdd} className="card p-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            required
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="عنوان الفيديو المخطط..."
            className="sm:col-span-2 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
          />
          <input
            type="date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-white text-sm font-bold"
          >
            <Plus className="w-4 h-4" />
            <span>أضف للتقويم</span>
          </button>
        </form>

        {loading ? (
          <div className="card p-6 h-40 animate-pulse" />
        ) : items.length === 0 ? (
          <div className="card p-8 text-center text-sm text-[var(--text-muted)]">
            التقويم فاضي حالياً. جدول أفكارك من صفحة الفكرة أو من الاستوديو.
          </div>
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="card p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-bold text-[var(--accent)]">{item.scheduledDate}</div>
                  <div className="font-bold text-sm">
                    {item.ideaId ? (
                      <Link href={`/ideas/${item.ideaId}`} className="hover:underline">
                        <BidiText>{item.title}</BidiText>
                      </Link>
                    ) : (
                      <BidiText>{item.title}</BidiText>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="حالة التنفيذ"
                    value={item.status}
                    onChange={(e) =>
                      updateStatus(
                        item.id,
                        e.target.value as "planned" | "filmed" | "published"
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-xs font-semibold"
                  >
                    <option value="planned">مخطط</option>
                    <option value="filmed">اتصور</option>
                    <option value="published">اتنشر</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                    title="حذف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
