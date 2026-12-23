import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mockCookieJar = new Map<string, string>();
const mockSetCalls: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      mockCookieJar.has(name) ? { name, value: mockCookieJar.get(name)! } : undefined,
    set: (name: string, value: string, options: Record<string, unknown>) => {
      mockSetCalls.push({ name, value, options });
      if (options.maxAge === 0 || value === "") {
        mockCookieJar.delete(name);
      } else {
        mockCookieJar.set(name, value);
      }
    },
    delete: (name: string) => {
      mockCookieJar.delete(name);
    },
  }),
}));

import { getDb, resetDbConnectionForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { profiles, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ScopedRepository } from "@/db/scoped";
import {
  clearSessionCookie,
  refreshSessionProfile,
  getSessionAuth,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { GET as authMeGet } from "@/app/api/auth/me/route";

describe("Vercel ephemeral /tmp SQLite session persistence", () => {
  const prevEnv: Record<string, string | undefined> = {};
  const tmpVercelDbPath = path.join(os.tmpdir(), "trend-video-app", "app.db");

  beforeEach(() => {
    prevEnv.VERCEL = process.env.VERCEL;
    prevEnv.DATABASE_URL = process.env.DATABASE_URL;
    prevEnv.SESSION_SECRET = process.env.SESSION_SECRET;
    prevEnv.COOKIE_SECURE = process.env.COOKIE_SECURE;

    mockCookieJar.clear();
    mockSetCalls.length = 0;

    process.env.VERCEL = "1";
    delete process.env.DATABASE_URL;
    delete process.env.COOKIE_SECURE;
    process.env.SESSION_SECRET = "test-vercel-shared-secret-32-chars-ok";

    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  afterEach(() => {
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it("keeps demo user logged in when switching to a brand-new empty Vercel container (legacy cookie too)", async () => {
    // Container A seeds and issues a legacy cookie (without email/displayName)
    seedDatabase();
    const legacyToken = signSessionToken({ userId: "user-demo-seed", role: "user" });
    mockCookieJar.set(SESSION_COOKIE_NAME, legacyToken);

    // Simulate Container B: fresh empty /tmp DB file
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const res = await authMeGet();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const json = await res.json();
    expect(json.user).not.toBeNull();
    expect(json.user.id).toBe("user-demo-seed");
    expect(json.user.email).toBe("demo@trendshot.local");
    expect(json.profiles.length).toBeGreaterThan(0);
  });

  it("keeps admin user logged in with admin role across fresh Vercel containers", async () => {
    seedDatabase();
    await setSessionCookie({
      id: "user-admin-seed",
      role: "admin",
      email: "admin@trendshot.local",
      displayName: "مدير المنصة",
    });

    // Simulate cold container B
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const auth = await getSessionAuth();
    expect(auth).not.toBeNull();
    expect(auth?.userId).toBe("user-admin-seed");
    expect(auth?.role).toBe("admin");
  });

  it("hydrates a newly signed-up custom user on a fresh Vercel container without breaking FK or security", async () => {
    const customId = crypto.randomUUID();
    const customEmail = "creator@example.com";
    const customName = "سارة — تجربة";

    // Container A issues cookie on signup
    await setSessionCookie({
      id: customId,
      role: "user",
      email: customEmail,
      displayName: customName,
    });

    // Simulate Container B: completely fresh empty /tmp SQLite DB
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const auth = await getSessionAuth();
    expect(auth).not.toBeNull();
    expect(auth?.userId).toBe(customId);
    expect(auth?.email).toBe(customEmail);
    expect(auth?.displayName).toBe(customName);
    expect(auth?.role).toBe("user");

    // Can read user and create profiles (FK to users satisfied)
    const repo = ScopedRepository.forUser(auth);
    expect(repo.getCurrentUser().email).toBe(customEmail);
    const profile = repo.createProfile({
      name: "قناة سارة",
      niche: "تقنية",
      targetAudience: "شباب مهتمين بالموبايل",
      onboardingCompleted: true,
    });
    expect(profile.userId).toBe(customId);

    // Hydrated row has an unusable password hash
    const row = getDb().select().from(users).where(eq(users.id, customId)).get();
    expect(row?.passwordHash.startsWith("ephemeral-session$")).toBe(true);
    expect(verifyPassword("anything123", row!.passwordHash)).toBe(false);
  });

  it("rejects tampered cookies and sets Secure flag by default on Vercel", async () => {
    await setSessionCookie({
      id: "user-demo-seed",
      role: "user",
      email: "demo@trendshot.local",
      displayName: "Demo",
    });

    expect(mockSetCalls[0].options.secure).toBe(true);
    expect(mockSetCalls[0].options.httpOnly).toBe(true);
    expect(mockSetCalls[0].options.sameSite).toBe("lax");

    const goodToken = mockCookieJar.get(SESSION_COOKIE_NAME)!;
    mockCookieJar.set(SESSION_COOKIE_NAME, `${goodToken}tampered`);
    expect(await getSessionAuth()).toBeNull();

    // Clear uses matching secure option and maxAge 0
    await clearSessionCookie();
    const last = mockSetCalls[mockSetCalls.length - 1];
    expect(last.options.maxAge).toBe(0);
    expect(last.options.secure).toBe(true);
    expect(mockCookieJar.has(SESSION_COOKIE_NAME)).toBe(false);
  });

  it("does NOT hydrate deleted/missing users on a persistent (non-ephemeral) database", async () => {
    const persistentDb = path.join(os.tmpdir(), `trendshot-persist-${crypto.randomUUID()}.db`);
    delete process.env.VERCEL;
    process.env.DATABASE_URL = persistentDb;
    resetDbConnectionForTests();
    seedDatabase();

    try {
      const ghostToken = signSessionToken({
        userId: "deleted-user-id",
        role: "user",
        email: "ghost@example.com",
        displayName: "Ghost",
      });
      mockCookieJar.set(SESSION_COOKIE_NAME, ghostToken);

      expect(await getSessionAuth()).toBeNull();
      const row = getDb().select().from(users).where(eq(users.id, "deleted-user-id")).get();
      expect(row).toBeUndefined();
    } finally {
      resetDbConnectionForTests();
      for (const suffix of ["", "-wal", "-shm"]) {
        const f = `${persistentDb}${suffix}`;
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
  });

  it("restores the active profile on a fresh container from the signed cookie (generate must not 404)", async () => {
    const customId = crypto.randomUUID();
    await setSessionCookie({
      id: customId,
      role: "user",
      email: "rest@example.com",
      displayName: "مطعم نجمة",
    });
    const authA = await getSessionAuth();
    const repoA = ScopedRepository.forUser(authA);
    const profile = repoA.createProfile({
      name: "مطعم نجمة",
      niche: "محل",
      targetAudience: "أهالي المنطقة",
      onboardingCompleted: true,
    });
    // Profile creation refreshes the cookie with the snapshot (route does this).
    await refreshSessionProfile(authA!, profile);

    // Container B: brand-new empty /tmp DB.
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const res = await authMeGet();
    const json = await res.json();
    expect(json.user.id).toBe(customId);
    expect(json.profiles).toHaveLength(1);
    expect(json.profiles[0].id).toBe(profile.id);
    expect(json.profiles[0].name).toBe("مطعم نجمة");

    const authB = await getSessionAuth();
    const repoB = ScopedRepository.forUser(authB);
    expect(repoB.getProfile(profile.id).niche).toBe("محل");
    // The exact call that used to throw "الملف الشخصي غير موجود":
    const job = repoB.createJob(profile.id, "suggest", { profileId: profile.id });
    expect(job.profileId).toBe(profile.id);
  });

  it("self-heals a legacy cookie (no snapshot) from the client-cached profile snapshot", async () => {
    const customId = crypto.randomUUID();
    await setSessionCookie({
      id: customId,
      role: "user",
      email: "legacy@example.com",
      displayName: "قديم",
    });
    const authA = await getSessionAuth();
    const profile = ScopedRepository.forUser(authA).createProfile({
      name: "قناة قديمة",
      niche: "كوميديا",
      targetAudience: "شباب",
      onboardingCompleted: true,
    });
    // Cookie intentionally NOT refreshed (pre-fix session like Osama's).

    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      const f = `${tmpVercelDbPath}${suffix}`;
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }

    const authB = await getSessionAuth();
    const repoB = ScopedRepository.forUser(authB);
    expect(repoB.listProfiles()).toHaveLength(0);
    // Generate request carries the client-cached snapshot:
    const job = repoB.createJob(profile.id, "suggest", {}, profile);
    expect(job.profileId).toBe(profile.id);
    expect(repoB.getProfile(profile.id).name).toBe("قناة قديمة");
  });

  it("does NOT resurrect a deleted profile on a persistent database", async () => {
    const persistentDb = path.join(os.tmpdir(), `trendshot-persist-${crypto.randomUUID()}.db`);
    delete process.env.VERCEL;
    process.env.DATABASE_URL = persistentDb;
    resetDbConnectionForTests();
    seedDatabase();
    try {
      const auth = {
        userId: "user-demo-seed",
        role: "user" as const,
        email: "demo@trendshot.local",
        displayName: "Demo",
      };
      const repo = ScopedRepository.forUser(auth);
      const profile = repo.createProfile({
        name: "هيتحذف",
        niche: "تجربة",
        targetAudience: "جمهور تجريبي",
      });
      repo.deleteProfile(profile.id);
      expect(() => repo.ensureProfile(profile.id, profile)).toThrow();
      expect(repo.restoreProfileSnapshot(profile)).toBeNull();
      expect(
        getDb().select().from(profiles).where(eq(profiles.id, profile.id)).get()
      ).toBeUndefined();
    } finally {
      resetDbConnectionForTests();
      for (const suffix of ["", "-wal", "-shm"]) {
        const f = `${persistentDb}${suffix}`;
        if (fs.existsSync(f)) fs.unlinkSync(f);
      }
    }
  });
});
