import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { generateStructuredWithRetry } from "@/ai/providers/live";
import { GENERATION_DEADLINE_MS } from "@/ai/pipeline";

describe("Phase 1 reliable generation", () => {
  it("has spec timeouts: route 300, client 295s, provider 60/120s, deadline 280s", () => {
    expect(readFileSync("src/app/api/ideas/generate/route.ts", "utf8")).toContain("maxDuration = 300");
    expect(readFileSync("src/lib/generate-client.ts", "utf8")).toContain("AbortSignal.timeout(295000)");
    const live = readFileSync("src/ai/providers/live.ts", "utf8");
    expect(live).toContain('params.tier === "strong" ? 120000 : 60000');
    expect(GENERATION_DEADLINE_MS).toBe(280_000);
  });

  it("fails fast with a clear Arabic error when the overall deadline passed", async () => {
    await expect(
      generateStructuredWithRetry({
        provider: "gemini",
        tier: "fast",
        systemPrompt: "s",
        userPrompt: "u",
        schema: z.object({ ok: z.boolean() }),
        userConfig: { apiKey: "test-key" },
        deadlineAt: Date.now() - 1,
        stage: "candidates",
      })
    ).rejects.toThrow(/الحد الأقصى للوقت/);
  });

  it("labels mock output as أفكار تجريبية in the UI", () => {
    expect(readFileSync("src/app/page.tsx", "utf8")).toContain("أفكار تجريبية");
    expect(readFileSync("src/components/IdeaCard.tsx", "utf8")).toContain("أفكار تجريبية");
  });
});
