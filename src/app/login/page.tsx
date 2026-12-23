"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { cacheSessionData } from "@/lib/use-session";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "فشل تسجيل الدخول");
      }
      if (json.user) cacheSessionData(json.user, []);
      router.push("/");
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
            <h1 className="text-2xl font-extrabold">تسجيل الدخول</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              أهلاً بيك في «فكرة تريند» — خطتك اليومية لفيديوهات قصيرة تتصور وتتشاف.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 text-red-700 dark:text-red-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold mb-1" htmlFor="login-email">
                البريد الإلكتروني
              </label>
              <input
                id="login-email"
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
              <label className="block text-sm font-semibold mb-1" htmlFor="login-password">
                كلمة المرور
              </label>
              <input
                id="login-password"
                type="password"
                required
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
              {loading ? "جاري الدخول..." : "دخول"}
            </button>
          </form>

          <p className="text-sm text-center text-[var(--text-muted)]">
            جديد هنا؟{" "}
            <Link href="/signup" className="text-[var(--accent)] font-bold hover:underline">
              اعمل حساب في ٣٠ ثانية
            </Link>
          </p>
        </div>
      </div>
    </AppShell>
  );
}
