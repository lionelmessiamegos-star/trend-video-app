"use client";

import { useCallback, useEffect, useState } from "react";
import type { ShellProfile, ShellUser } from "@/components/AppShell";

export interface FullProfile extends ShellProfile {
  userId: string;
  creatorType: string;
  subNiche: string | null;
  targetAudience: string;
  country: string;
  dialect: "egyptian_arabic" | "msa" | "english";
  goal: "reach" | "followers" | "sales" | "authority" | "fun";
  platformsJson: string;
  cameraMode: "on_camera" | "faceless" | "both";
  availablePeoplePlaces: string | null;
  equipment: string | null;
  timePerVideo: string | null;
  budget: string | null;
  tone: string | null;
  forbiddenTopicsJson: string;
  allowPoliticsReligion: number;
  referenceLinksJson: string;
}

const SESSION_CACHE_KEY = "trendshot-session-cache-v1";
let memoryCache: { user: ShellUser | null; profiles: FullProfile[] } | null = null;
let inFlight: Promise<{ user: ShellUser | null; profiles: FullProfile[] }> | null = null;

function readCache() {
  if (memoryCache) return memoryCache;
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
    if (raw) memoryCache = JSON.parse(raw);
  } catch {}
  return memoryCache;
}
export function cacheSessionData(user: ShellUser | null, profiles: FullProfile[] = []) {
  memoryCache = { user, profiles };
  try {
    if (user) sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(memoryCache));
    else sessionStorage.removeItem(SESSION_CACHE_KEY);
  } catch {}
}
export function clearSessionCache() { cacheSessionData(null, []); }

export function useSessionData() {
  const cached = typeof window !== "undefined" ? readCache() : null;
  const [user, setUser] = useState<ShellUser | null>(cached?.user ?? null);
  const [profiles, setProfiles] = useState<FullProfile[]>(cached?.profiles ?? []);
  const [loading, setLoading] = useState(!cached?.user);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      if (!readCache()?.user) setLoading(true);
      setError(null);
      let res: Response | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          res = await fetch("/api/auth/me", { cache: "no-store" });
          if (res.ok || res.status < 500) break;
        } catch (err) {
          lastErr = err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      if (!res) throw lastErr ?? new Error("تعذر تحميل بيانات الجلسة");
      if (!res.ok) throw new Error("تعذر تحميل بيانات الجلسة");
      let json = await res.json();

      // Ephemeral serverless DB: this container may not have the user's
      // profiles yet, while the client cache does. Restore them server-side
      // instead of blanking the profile (which caused "profile not found"
      // on generate). Only for the same user.
      const cached = readCache();
      const cachedProfiles: FullProfile[] =
        json.user && cached && cached.user?.id === json.user.id
          ? cached.profiles
          : [];
      if (cachedProfiles.length > 0) {
        const serverIds = new Set((json.profiles ?? []).map((p: FullProfile) => p.id));
        const missing = cachedProfiles.filter((p) => !serverIds.has(p.id));
        if (missing.length > 0) {
          try {
            const restoreRes = await fetch("/api/profiles/restore", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ profiles: missing }),
            });
            if (restoreRes.ok) {
              const restored = await restoreRes.json();
              if (Array.isArray(restored.profiles) && restored.profiles.length > 0) {
                json = { ...json, profiles: restored.profiles };
              }
            }
          } catch {}
          // Restore failed: keep the cached profiles visible so generate
          // can still send the snapshot and self-heal server-side.
          if (!json.profiles || json.profiles.length === 0) {
            json = { ...json, profiles: cachedProfiles };
          }
        }
      }

      setUser(json.user ?? null);
      setProfiles(json.profiles ?? []);
      cacheSessionData(json.user ?? null, json.profiles ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const activeProfile = profiles.find((p) => p.isActive === 1) ?? profiles[0] ?? null;

  return { user, profiles, activeProfile, loading, error, reload };
}
