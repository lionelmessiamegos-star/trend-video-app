import { describe, it, expect, vi, afterEach } from "vitest";
import { DEFAULT_GEMINI_MODEL } from "@/ai/gemini-models";
import { generateStructuredWithRetry, parseModelJson } from "@/ai/providers/live";
import {
  CandidatesResponseSchema,
  CritiquesResponseSchema,
  FinalIdeasResponseSchema,
} from "@/ai/types";

afterEach(() => vi.unstubAllGlobals());

describe("model JSON repair + tolerant schemas", () => {
  it("stable default model", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-2.5-flash");
  });

  it("parses fenced, trailing-comma, prefixed and truncated JSON", () => {
    expect(parseModelJson('```json\n{"ok":true,}\n```')).toEqual({ ok: true });
    expect(parseModelJson('Here: {"ok":true} done')).toEqual({ ok: true });
    expect(parseModelJson('{"ideas":[{"title":"فكرة')).toEqual({
      ideas: [{ title: "فكرة" }],
    });
  });

  it("repairs candidate/critique shape drift", () => {
    const c = CandidatesResponseSchema.parse([
      { title: "فلافل", trendId: "", hookPreview: "استنى" },
    ]);
    expect(c.candidates[0].id).toBe("candidate-1");
    expect(c.candidates[0].trendId).toBeNull();
    const r = CritiquesResponseSchema.parse({
      critiques: { candidateId: "candidate-1", marketerPass: "نعم", scrollerPass: 1, overallScore: "85" },
    });
    expect(r.critiques[0]).toMatchObject({ marketerPass: true, scrollerPass: true, overallScore: 85 });
  });

  it("repairs a sparse final idea instead of rejecting it", () => {
    const out = FinalIdeasResponseSchema.parse({
      ideas: [
        {
          title: "أرخص سندويتش فلافل",
          hooks: ["بكام ده؟"],
          shotList: ["لقطة السندويتش"],
          platformAdaptations: { platform: "تيك توك", caption: "جربناه" },
          effortLevel: "سهل",
          rubric: { hookStrength: "9" },
          trendCitation: { title: "بدون معرف" },
        },
      ],
    });
    expect(out.ideas[0].hooks).toHaveLength(3);
    expect(out.ideas[0].shotList.length).toBeGreaterThanOrEqual(3);
    expect(out.ideas[0].trendCitation).toBeNull();
    expect(out.ideas[0].rubric.hookStrength).toBe(9);
  });

  it("validation failure switches from newer model to stable fallback", async () => {
    const models: string[] = [];
    const replies = ['{"wrong":true}', '{"candidates":[{"title":"فكرة","hookPreview":"استنى"}]}'];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        models.push(decodeURIComponent(url.match(/\/models\/([^:]+):/)![1]));
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: replies.shift() }] }, finishReason: "STOP" }],
            usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 },
          }),
          text: async () => "",
        };
      })
    );
    const result = await generateStructuredWithRetry({
      provider: "gemini",
      tier: "fast",
      systemPrompt: "s",
      userPrompt: "u",
      schema: CandidatesResponseSchema,
      schemaHint: '{"candidates":[]}',
      userConfig: { apiKey: "test-key", model: "gemini-3.8-flash" },
      retryDelayMs: 0,
    });
    expect(models).toEqual(["gemini-3.8-flash", "gemini-2.5-flash"]);
    expect(result.data.candidates).toHaveLength(1);
  });
});
