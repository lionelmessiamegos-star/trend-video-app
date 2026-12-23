"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarDays,
  Compass,
  Flame,
  Home,
  Lightbulb,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  TrendingUp,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { BidiText } from "./BidiText";
import { clearSessionCache } from "@/lib/use-session";

export interface ShellUser {
  id: string;
  email: string;
  displayName: string;
  role: "user" | "admin";
}

export interface ShellProfile {
  id: string;
  name: string;
  niche: string;
  isActive: number;
  onboardingCompleted: number;
}

export function AppShell({
  user,
  profiles = [],
  onProfileSwitched,
  children,
}: {
  user: ShellUser | null;
  profiles?: ShellProfile[];
  onProfileSwitched?: (profileId: string) => void;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  const activeProfile = profiles.find((p) => p.isActive === 1) ?? profiles[0] ?? null;

  async function handleLogout() {
    clearSessionCache();
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  async function handleSwitchProfile(profileId: string) {
    await fetch(`/api/profiles/${profileId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isActive: true,
        profileSnapshot: profiles.find((p) => p.id === profileId),
      }),
    });
    if (onProfileSwitched) {
      onProfileSwitched(profileId);
    } else {
      router.refresh();
    }
  }

  const navItems = [
    { href: "/", label: "الرئيسية", icon: Home },
    { href: "/trends", label: "التريندات", icon: Flame },
    { href: "/studio", label: "عندي فكرة", icon: Lightbulb },
    { href: "/calendar", label: "التقويم", icon: CalendarDays },
    { href: "/saved", label: "المحفوظة", icon: Compass },
    { href: "/results", label: "النتائج", icon: TrendingUp },
    { href: "/settings", label: "الإعدادات", icon: Settings },
  ];

  if (user?.role === "admin") {
    navItems.push({ href: "/admin", label: "الإدارة", icon: ShieldCheck });
  }

  return (
    <div className="min-h-dvh flex flex-col pb-20 md:pb-0">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2 font-bold text-base sm:text-lg text-[var(--accent)] shrink-0"
            >
              <span className="w-8 h-8 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center text-sm font-extrabold">
                ف
              </span>
              <span>فكرة تريند</span>
            </Link>

            {user && profiles.length > 0 && (
              <select
                aria-label="تبديل الملف الشخصي"
                value={activeProfile?.id ?? ""}
                onChange={(e) => handleSwitchProfile(e.target.value)}
                className="ms-2 max-w-[150px] sm:max-w-[220px] truncate text-xs sm:text-sm px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.niche})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {user?.role === "admin" && (
              <Link
                href="/admin"
                aria-label="لوحة الإدارة"
                title="لوحة الإدارة"
                className={`md:hidden p-2 rounded-lg border transition ${
                  pathname === "/admin"
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
              </Link>
            )}
            <Link
              href="/settings"
              aria-label="الإعدادات"
              title="الإعدادات"
              className={`md:hidden p-2 rounded-lg border transition ${
                pathname === "/settings"
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border)] hover:bg-[var(--surface-muted)]"
              } ${user ? "" : "hidden"}`}
            >
              <Settings className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label="تبديل الوضع الليلي والنهاري"
              className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-muted)] transition"
            >
              {resolvedTheme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm border border-[var(--border)] hover:bg-[var(--surface-muted)]"
                title="تسجيل الخروج"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            ) : (
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold bg-[var(--accent)] text-white"
              >
                دخول
              </Link>
            )}
          </div>
        </div>

        {/* Desktop Nav */}
        {user && (
          <nav className="hidden md:flex max-w-6xl mx-auto px-6 gap-1 pb-2 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {user && (
          <div className="sr-only">
            <BidiText>{user.displayName}</BidiText>
          </div>
        )}
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      {user && (
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur">
          <div className="grid grid-cols-5 h-16">
            {navItems.slice(0, 5).map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                    active ? "text-[var(--accent)] font-bold" : "text-[var(--text-muted)]"
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
