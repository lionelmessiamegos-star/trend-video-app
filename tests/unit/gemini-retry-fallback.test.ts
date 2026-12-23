import { describe, it, expect, vi, afterEach } from "vitest";
import { z } from "zod";
import {
  generateStructuredWithRetry,
  fallbackModelName,
} from "@/ai/providers/live";
import { arabicGenerateError, postGenerateIdeas } from "@/lib/generate-client";

const schema = z.object({ ok: z.boolean() });
const userConfig = { apiKey: "test-key-1234567890", model: "gemini-3.8-flash" };

function okResponse() {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ ok: true }) }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
    }),
    text: async () => "",
  };
}
function errResponse(status: number) {
  return {
    ok: false,
    status,
    json: async () => ({}),
    text: async () => JSON.stringify({ error: { message: "overloaded" } }),
  };
}
function modelOf(url: string): string {
  const m = url.match(/\/models\/([^:]+):generateContent/);
  return m ? decodeURIComponent(m[1]) : url;
}

afterEach(() => vi.unstubAllGlobals());

describe("Gemini retry + fallback model", () => {
  it("503 twice on primary, then succeeds on fallback model", async () => {
    const models: string[] = [];
    const queue = [errResponse(503), errResponse(503), okResponse()];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        models.push(modelOf(url));
        return queue.shift();
      })
    );
    const result = await generateStructuredWithRetry({
      provider: "gemini",
      tier: "fast",
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      userConfig,
      retryDelayMs: 0,
    });
    expect(models).toEqual(["gemini-3.8-flash", "gemini-3.8-flash", "gemini-2.5-flash"]);
    expect(result.model).toBe("gemini-2.5-flash");
    expect(result.data).toEqual({ ok: true });
  });

  it("single 503 then same-model retry succeeds (no fallback needed)", async () => {
    const models: string[] = [];
    const queue = [errResponse(503), okResponse()];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        models.push(modelOf(url));
        return queue.shift();
      })
    );
    const result = await generateStructuredWithRetry({
      provider: "gemini",
      tier: "fast",
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      userConfig,
      retryDelayMs: 0,
    });
    expect(models).toEqual(["gemini-3.8-flash", "gemini-3.8-flash"]);
    expect(result.model).toBe("gemini-3.8-flash");
  });

  it("timeout goes straight to fallback model", async () => {
    const models: string[] = [];
    let call = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        models.push(modelOf(url));
        call++;
        if (call === 1) {
          const e = new Error("The operation was aborted due to timeout");
          e.name = "TimeoutError";
          throw e;
        }
        return okResponse();
      })
    );
    const result = await generateStructuredWithRetry({
      provider: "gemini",
      tier: "strong",
      systemPrompt: "s",
      userPrompt: "u",
      schema,
      userConfig,
      retryDelayMs: 0,
    });
    expect(models).toEqual(["gemini-3.8-flash", "gemini-2.5-flash"]);
    expect(result.data).toEqual({ ok: true });
  });

  it("persistent 503 throws an Arabic message after retry + fallback", async () => {
    const models: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        models.push(modelOf(url));
        return errResponse(503);
      })
    );
    await expect(
      generateStructuredWithRetry({
        provider: "gemini",
        tier: "fast",
        systemPrompt: "s",
        userPrompt: "u",
        schema,
        userConfig,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(/مشغولة مؤقتاً.*موديل احتياطي/);
    expect(models).toHaveLength(3);
  });

  it("invalid key (403) is not retried", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls++;
        return errResponse(403);
      })
    );
    await expect(
      generateStructuredWithRetry({
        provider: "gemini",
        tier: "fast",
        systemPrompt: "s",
        userPrompt: "u",
        schema,
        userConfig,
        retryDelayMs: 0,
      })
    ).rejects.toThrow(/مفتاح Gemini/);
    expect(calls).toBe(1);
  });

  it("fallback model differs from primary", () => {
    expect(fallbackModelName("gemini", "gemini-3.8-flash")).toBe("gemini-2.5-flash");
    expect(fallbackModelName("gemini", "gemini-2.5-flash")).toBe("gemini-2.5-flash-lite");
  });
});

describe("Arabic client error mapping", () => {
  it("maps browser abort/timeout English to Arabic", () => {
    const e = new Error("The operation was aborted due to timeout");
    e.name = "AbortError";
    expect(arabicGenerateError(e)).toMatch(/أخد وقت طويل/);
    expect(arabicGenerateError(e)).not.toMatch(/aborted/);
  });

  it("passes Arabic server messages through, hides English ones", () => {
    expect(arabicGenerateError(new Error("خدمة Gemini مشغولة مؤقتاً (503)"))).toContain("مشغولة");
    expect(arabicGenerateError(new Error("Unexpected token < in JSON"))).toMatch(/حصل خطأ/);
  });

  it("non-JSON 504 response becomes Arabic timeout message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 504,
        text: async () => "<html>Gateway Timeout</html>",
      }))
    );
    await expect(postGenerateIdeas({ profileId: "x" })).rejects.toThrow(/أخد وقت طويل/);
  });
});
