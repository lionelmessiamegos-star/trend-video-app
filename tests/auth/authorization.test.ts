import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { resetDbConnectionForTests, getDb } from "@/db";
import { seedDatabase } from "@/db/seed";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth";
import { AuthorizationError, ScopedRepository } from "@/db/scoped";
import { runIdeaPipeline, selectEligibleTrends } from "@/ai/pipeline";
import { trends } from "@/db/schema";

describe("Database Authorization Isolation & Idea Pipeline Guarantees", () => {
  let tmpDbPath = "";

  beforeEach(() => {
    tmpDbPath = path.join(os.tmpdir(), `trendshot-test-${crypto.randomUUID()}.db`);
    process.env.DATABASE_URL = tmpDbPath;
    process.env.AI_PROVIDER = "mock";
    resetDbConnectionForTests();
    seedDatabase();
  });

  afterEach(() => {
    resetDbConnectionForTests();
    if (tmpDbPath && fs.existsSync(tmpDbPath)) {
      fs.unlinkSync(tmpDbPath);
    }
  });

  it("prevents User B from reading, updating, or deleting User A's profile or ideas", async () => {
    const db = getDb();
    const now = Date.now();
    const userAId = "user-a-iso";
    const userBId = "user-b-iso";

    db.insert(users)
      .values([
        {
          id: userAId,
          email: "a@test.local",
          passwordHash: hashPassword("Password123!"),
          displayName: "User A",
          role: "user",
          theme: "light",
          uiLanguage: "ar",
          createdAt: now,
          updatedAt: now,
        },
        {
          id: userBId,
          email: "b@test.local",
          passwordHash: hashPassword("Password123!"),
          displayName: "User B",
          role: "user",
          theme: "light",
          uiLanguage: "ar",
          createdAt: now,
          updatedAt: now,
        },
      ])
      .run();

    const repoA = ScopedRepository.forUser({
      userId: userAId,
      role: "user",
      email: "a@test.local",
      displayName: "User A",
    });
    const repoB = ScopedRepository.forUser({
      userId: userBId,
      role: "user",
      email: "b@test.local",
      displayName: "User B",
    });

    const profileA = repoA.createProfile({
      name: "قناة أ",
      niche: "طبخ",
      targetAudience: "طلاب",
      onboardingCompleted: true,
    });

    const generated = await runIdeaPipeline({
      repo: repoA,
      profileId: profileA.id,
      mode: "suggest",
      targetCount: 2,
    });
    expect(generated.ideas.length).toBeGreaterThan(0);
    const ideaA = generated.ideas[0];

    // User B cannot access Profile A or Idea A
    expect(() => repoB.getProfile(profileA.id)).toThrow(AuthorizationError);
    expect(() => repoB.updateProfile(profileA.id, { name: "hacked" })).toThrow(AuthorizationError);
    expect(() => repoB.deleteProfile(profileA.id)).toThrow(AuthorizationError);
    expect(() => repoB.getIdea(ideaA.id)).toThrow(AuthorizationError);
    expect(() => repoB.updateIdeaStatus(ideaA.id, "rejected")).toThrow(AuthorizationError);
    expect(() =>
      repoB.recordFeedback({ ideaId: ideaA.id, action: "reject", rejectReason: "spam" })
    ).toThrow(AuthorizationError);
    expect(repoB.listIdeas()).toHaveLength(0);
  });

  it("prevents regular users from invoking Admin repository methods", () => {
    const repoUser = ScopedRepository.forUser({
      userId: "user-demo-seed",
      role: "user",
      email: "demo@trendshot.local",
      displayName: "Demo",
    });
    expect(() => ScopedRepository.forAdmin({
      userId: "user-demo-seed",
      role: "user",
      email: "demo@trendshot.local",
      displayName: "Demo",
    })).toThrow(AuthorizationError);
    expect(() => repoUser.adminListUsers()).toThrow(AuthorizationError);
    expect(() => repoUser.adminReviewKnowledgeEntry("kb-pending-example", "approved")).toThrow(
      AuthorizationError
    );
  });

  it("never builds ideas on unverified memes, expired trends, or political trends unless opted in", () => {
    const db = getDb();
    const now = Date.now();
    // Insert an expired trend and a political trend
    db.insert(trends)
      .values([
        {
          id: "trend-expired-test",
          type: "topic",
          title: "تريند قديم جداً منتهي",
          normalizedKey: "تريند قديم",
          aliasesJson: "[]",
          description: "منتهي",
          examplesJson: "[]",
          platformsJson: '["tiktok"]',
          country: "EG",
          language: "ar",
          nichesJson: '["عام"]',
          firstSeenAt: now - 30 * 24 * 3600_000,
          lastSeenAt: now - 20 * 24 * 3600_000,
          sourceLinksJson: "[]",
          confidence: 0.5,
          score: 10,
          scoreBreakdownJson: "{}",
          stage: "expired",
          safetyFlagsJson: "[]",
          requiresHumanReview: 0,
          isBlocked: 0,
          dataOrigin: "manual",
          memeDetailsJson: null,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: "trend-political-test",
          type: "topic",
          title: "انتخابات مجلس النواب",
          normalizedKey: "انتخابات مجلس النواب",
          aliasesJson: "[]",
          description: "سياسي",
          examplesJson: "[]",
          platformsJson: '["tiktok"]',
          country: "EG",
          language: "ar",
          nichesJson: '["أخبار"]',
          firstSeenAt: now - 3600_000,
          lastSeenAt: now - 1800_000,
          sourceLinksJson: "[]",
          confidence: 0.8,
          score: 80,
          scoreBreakdownJson: "{}",
          stage: "rising",
          safetyFlagsJson: '["political"]',
          requiresHumanReview: 0,
          isBlocked: 0,
          dataOrigin: "manual",
          memeDetailsJson: null,
          createdAt: now,
          updatedAt: now,
        },
      ])
      .run();

    const all = db.select().from(trends).all();
    const selectedDefault = selectEligibleTrends({
      allTrends: all,
      allowPoliticsReligion: false,
      forbiddenTopics: [],
      niche: "طبخ",
    });

    const ids = selectedDefault.map((t) => t.id);
    expect(ids).not.toContain("trend-expired-test");
    expect(ids).not.toContain("trend-manual-unverified-meme");
    expect(ids).not.toContain("trend-political-test");
    expect(ids).toContain("trend-manual-expectation-reality");
  });
});
