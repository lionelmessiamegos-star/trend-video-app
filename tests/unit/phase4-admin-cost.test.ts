import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { getDb, resetDbConnectionForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { knowledgeEntries } from "@/db/schema";
import { AuthorizationError, ScopedRepository } from "@/db/scoped";
import { getSpendingStatus, recordAIUsage, estimateCallCostUsd } from "@/ai/cost";
import { checkOfficialKnowledgeSources } from "@/knowledge/checker";
import { eq } from "drizzle-orm";

describe("Phase 4: Admin Workflows, Cost Guardrails & KB Checker", () => {
  let tmpDbPath = "";

  beforeEach(() => {
    tmpDbPath = path.join(os.tmpdir(), `trendshot-p4-${crypto.randomUUID()}.db`);
    process.env.DATABASE_URL = tmpDbPath;
    resetDbConnectionForTests();
    seedDatabase();
  });

  afterEach(() => {
    resetDbConnectionForTests();
    if (tmpDbPath && fs.existsSync(tmpDbPath)) {
      fs.unlinkSync(tmpDbPath);
    }
  });

  it("enforces daily and monthly AI spending caps accurately", () => {
    const adminRepo = ScopedRepository.forAdmin({
      userId: "user-admin-seed",
      role: "admin",
      email: "admin@trendshot.local",
      displayName: "Admin",
    });

    adminRepo.adminSetSetting("ai_daily_limit_usd", "0.50");
    adminRepo.adminSetSetting("ai_monthly_limit_usd", "10.00");

    expect(getSpendingStatus().blocked).toBe(false);

    // Log usage below limit
    recordAIUsage({
      userId: "user-demo-seed",
      operation: "test_call_1",
      provider: "openai",
      model: "gpt-4o",
      tier: "strong",
      promptVersion: "v1",
      inputTokens: 10000,
      outputTokens: 5000,
      costUsd: 0.2,
      latencyMs: 500,
      success: true,
    });
    expect(getSpendingStatus().blocked).toBe(false);

    // Push past daily cap
    recordAIUsage({
      userId: "user-demo-seed",
      operation: "test_call_2",
      provider: "openai",
      model: "gpt-4o",
      tier: "strong",
      promptVersion: "v1",
      inputTokens: 20000,
      outputTokens: 10000,
      costUsd: 0.35,
      latencyMs: 600,
      success: true,
    });
    const status = getSpendingStatus();
    expect(status.dailyExceeded).toBe(true);
    expect(status.blocked).toBe(true);

    // Cost estimator sanity
    expect(estimateCallCostUsd("gpt-4o-mini", 1_000_000, 1_000_000)).toBeCloseTo(0.75, 4);
  });

  it("allows admins to curate memes/trends, edit platform rules, and logs audit events", () => {
    const adminRepo = ScopedRepository.forAdmin({
      userId: "user-admin-seed",
      role: "admin",
      email: "admin@trendshot.local",
      displayName: "Admin",
    });

    const created = adminRepo.adminCreateManualTrend({
      type: "meme",
      title: "ميم اختبار الميزانية في آخر الشهر",
      description: "ميم مصري ساخر عن مصروف آخر الشهر.",
      platforms: ["tiktok", "instagram_reels"],
      niches: ["كوميديا", "تمويل شخصي"],
      memeDetails: {
        whereUsed: "تيك توك مصر",
        tone: "ساخر لطيف",
        jokeStructure: "أول الشهر vs آخر الشهر",
        suitableUse: "نصائح التوفير",
        badUse: "الشماتة",
        verificationStatus: "unverified",
      },
    });
    expect(created.dataOrigin).toBe("manual");

    adminRepo.adminUpdatePlatformRule("tiktok", { maxHashtags: 4 });
    const rule = adminRepo.adminListPlatformRules().find((r) => r.platform === "tiktok");
    expect(rule?.maxHashtags).toBe(4);

    const logs = adminRepo.adminListAuditLogs(20);
    expect(logs.some((l) => l.action === "trend_created_manual")).toBe(true);
    expect(logs.some((l) => l.action === "platform_rule_updated")).toBe(true);

    const userRepo = ScopedRepository.forUser({
      userId: "user-demo-seed",
      role: "user",
      email: "demo@trendshot.local",
      displayName: "Demo",
    });
    expect(() => userRepo.adminCreateKnowledgeEntry({
      platform: "tiktok",
      statement: "unauthorized entry test",
      source: "test",
      sourceType: "official",
      confidence: "low",
    })).toThrow(AuthorizationError);
  });

  it("only creates PENDING knowledge entries when official docs change", async () => {
    let bodyContent = "<html><body><h1>Algorithm guide v1</h1></body></html>";
    const mockFetch = (async () =>
      new Response(bodyContent, { status: 200, headers: { "Content-Type": "text/html" } })) as typeof fetch;

    // Run 1: saves baseline
    const r1 = await checkOfficialKnowledgeSources(mockFetch);
    expect(r1.reachable).toBe(3);
    expect(r1.pendingCreated).toBe(0);

    // Run 2: unchanged
    const r2 = await checkOfficialKnowledgeSources(mockFetch);
    expect(r2.changesDetected).toBe(0);
    expect(r2.pendingCreated).toBe(0);

    // Run 3: changed -> creates pending entries, never auto-approved
    bodyContent = "<html><body><h1>Algorithm guide v2 with updated Shorts metrics</h1></body></html>";
    const r3 = await checkOfficialKnowledgeSources(mockFetch);
    expect(r3.changesDetected).toBe(3);
    expect(r3.pendingCreated).toBe(3);

    const db = getDb();
    const pendingRows = db
      .select()
      .from(knowledgeEntries)
      .where(eq(knowledgeEntries.status, "pending"))
      .all();
    expect(pendingRows.length).toBeGreaterThanOrEqual(4); // 1 seeded + 3 newly detected
  });
});
