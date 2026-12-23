"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { cacheSessionData } from "@/lib/use-session";

export default function SignupPage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName, email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "تعذر إنشاء الحساب");
      }
      if (json.user) cacheSessionData(json.user, []);
      router.push("/onboarding");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AppShell user={null}>
      <div className="max-w-md mx-auto py-8">
        <div className="card p-6 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold">إنشاء حساب جديد</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              عرّفنا نفسك مرة واحدة وبعدها هنجيبلك أفكار يومية جاهزة للتصوير.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1" htmlFor="signup-name">
                الاسم
              </label>
              <input
                id="signup-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="مثال: أحمد / مطعم البركة"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1" htmlFor="signup-email">
                البريد الإلكتروني
              </label>
              <input
                id="signup-email"
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-start"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold mb-1" htmlFor="signup-password">
                كلمة المرور (8 أحرف على الأقل)
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] text-start"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-strong)] text-white font-bold transition disabled:opacity-60"
            >
              {loading ? "جاري الإنشاء..." : "ابدأ الإعداد السريع"}
            </button>
          </form>

          <p className="text-sm text-center text-[var(--text-muted)]">
            عندك حساب بالفعل؟{" "}
            <Link href="/login" className="text-[var(--accent)] font-bold hover:underline">
              سجل دخول
            </Link>
          </p>
        </div>
      </div>
    </AppShell>
  );
}
