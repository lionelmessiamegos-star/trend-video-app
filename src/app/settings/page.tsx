"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useSessionData } from "@/lib/use-session";
import { useTheme } from "@/components/ThemeProvider";
import { BidiText } from "@/components/BidiText";
import { GeminiSettingsCard } from "@/components/GeminiSettingsCard";

export default function SettingsPage() {
  const router = useRouter();
  const { user, profiles, activeProfile, loading, error: sessionError, reload } = useSessionData();
  const { theme, setTheme } = useTheme();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!loading && !sessionError && !user) {
      router.replace("/login");
    }
  }, [loading, sessionError, user, router]);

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

  if (!loading && !user) {
    return null;
  }

  async function handleActivateProfile(profileId: string) {
    await fetch(`/api/profiles/${profileId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: true }),
    });
    setStatusMsg("تم تبديل الملف الشخصي النشط.");
    await reload();
  }

  async function handleDeleteProfile(profileId: string) {
    await fetch(`/api/profiles/${profileId}`, { method: "DELETE" });
    setStatusMsg("تم حذف الملف.");
    await reload();
  }

  async function handleDeleteAccount() {
    await fetch("/api/account", { method: "DELETE" });
    router.push("/login");
    router.refresh();
  }

  return (
    <AppShell user={user} profiles={profiles} onProfileSwitched={reload}>
      <div className="max-w-3xl mx-auto space-y-5">
        <h1 className="text-2xl font-extrabold">الإعدادات والملفات الشخصية</h1>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-sm">
            {statusMsg}
          </div>
        )}

        {/* Gemini API Key & Model Selection */}
        <GeminiSettingsCard />

        {/* Profiles List */}
        <section className="card p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base">حساباتك وقنواتك ({profiles.length})</h2>
              <p className="text-xs text-[var(--text-muted)]">
                تقدر تضيف أكتر من ملف (مثلاً: حسابك الشخصي + صفحة محلك).
              </p>
            </div>
            <Link
              href="/onboarding"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] text-white text-xs font-bold"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة ملف جديد</span>
            </Link>
          </div>

          <div className="space-y-2.5">
            {profiles.map((p) => (
              <div
                key={p.id}
                className={`card-muted p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                  activeProfile?.id === p.id ? "ring-2 ring-[var(--accent)]" : ""
                }`}
              >
                <div>
                  <div className="font-bold text-sm flex items-center gap-2">
                    <BidiText>{p.name}</BidiText>
                    {activeProfile?.id === p.id && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--accent)] text-white">
                        نشط
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[var(--text-muted)] mt-0.5">
                    <BidiText>{p.niche}</BidiText> • {p.country} • {p.dialect}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeProfile?.id !== p.id && (
                    <button
                      type="button"
                      onClick={() => handleActivateProfile(p.id)}
                      className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs font-semibold hover:bg-[var(--surface)]"
                    >
                      تفعيل
                    </button>
                  )}
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteProfile(p.id)}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-500/10"
                      title="حذف الملف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Theme & Display */}
        <section className="card p-5 space-y-3">
          <h2 className="font-bold text-base">المظهر</h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: "system", label: "تلقائي (حسب الجهاز)" },
                { id: "light", label: "الوضع النهاري" },
                { id: "dark", label: "الوضع الليلي" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTheme(opt.id)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold border ${
                  theme === opt.id
                    ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--surface-muted)]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Privacy: Export & Delete */}
        <section className="card p-5 space-y-4">
          <h2 className="font-bold text-base">بياناتك وخصوصيتك</h2>
          <p className="text-xs text-[var(--text-muted)]">
            لك الحق الكامل في تنزيل نسخة من كل ملفاتك وأفكارك ونتائجك أو حذف حسابك نهائياً.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/api/profiles/export"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm font-semibold hover:bg-[var(--surface-muted)]"
            >
              <Download className="w-4 h-4" />
              <span>تصدير كل بياناتي (JSON)</span>
            </a>

            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/40 text-red-600 text-sm font-semibold hover:bg-red-500/10"
              >
                <Trash2 className="w-4 h-4" />
                <span>حذف حسابي نهائياً</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
                >
                  تأكيد الحذف النهائي
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
