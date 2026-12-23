import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mockCookieJar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      mockCookieJar.has(name) ? { name, value: mockCookieJar.get(name)! } : undefined,
    set: (name: string, value: string) => {
      if (value === "") mockCookieJar.delete(name);
      else mockCookieJar.set(name, value);
    },
    delete: (name: string) => mockCookieJar.delete(name),
  }),
}));

import { getDb, hasPersistentDb, isEphemeralDb, resetDbConnectionForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { encryptSecret } from "@/lib/crypto";

describe("Gemini key snapshot + persistent DB flags", () => {
  const prev = { ...process.env };
  const tmpDb = path.join(os.tmpdir(), "trend-video-app", "app.db");

  beforeEach(() => {
    mockCookieJar.clear();
    process.env.VERCEL = "1";
    delete process.env.DATABASE_URL;
    delete process.env.TURSO_DATABASE_URL;
    process.env.SESSION_SECRET = "test-session-secret-at-least-32-chars-long!!";
    resetDbConnectionForTests();
    for (const suffix of ["", "-wal", "-shm"]) {
      try { fs.unlinkSync(tmpDb + suffix); } catch { /* fresh */ }
    }
    seedDatabase();
  });

  afterEach(() => {
    resetDbConnectionForTests();
    process.env = { ...prev };
  });

  it("restores the encrypted Gemini key from the signed cookie in a fresh container", async () => {
    const keyEnc = encryptSecret("AIza-test-key-1234567890");
    const token = signSessionToken({
      userId: "user-ai-snapshot",
      role: "user",
      email: "ai-snapshot@example.com",
      displayName: "مستخدم",
      profile: null,
      ai: { keyEnc, model: "gemini-2.5-flash" },
    });
    // The plaintext key must never appear in the cookie.
    expect(token).not.toContain("AIza-test-key");
    mockCookieJar.set(SESSION_COOKIE_NAME, token);

    const auth = await getSessionAuth();
    expect(auth?.userId).toBe("user-ai-snapshot");

    const repo = ScopedRepository.forUser(auth);
    expect(repo.getUserAiSettingsPublic().hasGeminiKey).toBe(true);
    expect(repo.getUserGeminiConfig()).toEqual({
      apiKey: "AIza-test-key-1234567890",
      model: "gemini-2.5-flash",
    });
    expect(getDb()).toBeTruthy();
  });

  it("treats Turso configuration as persistent (not ephemeral)", () => {
    expect(hasPersistentDb()).toBe(false);
    expect(isEphemeralDb()).toBe(true);
    process.env.TURSO_DATABASE_URL = "libsql://example.turso.io";
    expect(hasPersistentDb()).toBe(true);
    expect(isEphemeralDb()).toBe(false);
  });

  it("libsql driver is drizzle/better-sqlite3 compatible locally", async () => {
    const { default: LibsqlDatabase } = await import("libsql");
    const { drizzle } = await import("drizzle-orm/better-sqlite3");
    const schema = await import("@/db/schema");
    const { MIGRATION_SQL } = await import("@/db/migration-sql");
    const sqlite = new LibsqlDatabase(":memory:");
    sqlite.exec(MIGRATION_SQL);
    const db = drizzle(sqlite as never, { schema });
    const now = Date.now();
    db.insert(schema.users).values({
      id: "u1", email: "a@b.co", passwordHash: "x", displayName: "A",
      role: "user", theme: "system", uiLanguage: "ar",
      createdAt: now, updatedAt: now,
    }).run();
    const row = db.select().from(schema.users).get();
    expect(row?.email).toBe("a@b.co");
    sqlite.close();
  });
});
