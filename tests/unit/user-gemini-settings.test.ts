import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { z } from "zod";
import { decryptSecret, encryptSecret, maskApiKey } from "@/lib/crypto";
import { getDb, resetDbConnectionForTests } from "@/db";
import { users } from "@/db/schema";
import { ScopedRepository } from "@/db/scoped";
import {
  CURATED_GEMINI_MODELS,
  DEFAULT_GEMINI_MODEL,
  fetchLiveGeminiModels,
} from "@/ai/gemini-models";
import {
  detectConfiguredProvider,
  generateStructuredWithRetry,
  resolveModelName,
} from "@/ai/providers/live";

describe("User Gemini API Key & Model Selection", () => {
  let tmpDir: string;
  let origDbUrl: string | undefined;
  let origAiProvider: string | undefined;
  let origGeminiKey: string | undefined;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "trendshot-gemini-test-"));
    origDbUrl = process.env.DATABASE_URL;
    origAiProvider = process.env.AI_PROVIDER;
    origGeminiKey = process.env.GEMINI_API_KEY;
    process.env.DATABASE_URL = path.join(tmpDir, "test.db");
    process.env.AI_PROVIDER = "mock";
    delete process.env.GEMINI_API_KEY;
    resetDbConnectionForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetDbConnectionForTests();
    if (origDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = origDbUrl;
    if (origAiProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = origAiProvider;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function seedUser(email: string, displayName: string) {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = Date.now();
    db.insert(users)
      .values({
        id,
        email,
        passwordHash: "test-hash",
        displayName,
        role: "user",
        theme: "system",
        uiLanguage: "ar",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return { userId: id, role: "user" as const, email, displayName };
  }

  it("encrypts and decrypts secrets safely with unique IVs and tamper rejection", () => {
    const secret = "AIzaSyTestSecretKey1234567890ABCDEF";
    const enc1 = encryptSecret(secret);
    const enc2 = encryptSecret(secret);

    expect(enc1).not.toBe(secret);
    expect(enc1).not.toBe(enc2); // fresh random IV per call
    expect(decryptSecret(enc1)).toBe(secret);
    expect(decryptSecret(enc2)).toBe(secret);

    // Tampered ciphertext must fail authentication tag check
    const tampered = enc1.slice(0, -2) + (enc1.endsWith("AA") ? "BB" : "AA");
    expect(decryptSecret(tampered)).toBeNull();

    // Masking hides middle characters
    expect(maskApiKey(secret)).toBe("AIza••••CDEF");
    expect(maskApiKey("short")).toBe("••••");
  });

  it("isolates Gemini settings between users and never exposes raw keys in exports", () => {
    const ctxA = seedUser("alice@example.com", "أليس");
    const ctxB = seedUser("bob@example.com", "بوب");
    const repoA = ScopedRepository.forUser(ctxA);
    const repoB = ScopedRepository.forUser(ctxB);

    const keyA = "AIzaSyAliceSecretKey9999999999999";
    const savedA = repoA.saveUserAiSettings({
      geminiApiKey: keyA,
      geminiModel: "gemini-3.1-pro-preview",
    });

    expect(savedA.hasGeminiKey).toBe(true);
    expect(savedA.geminiKeyHint).toBe("AIza••••9999");
    expect(savedA.geminiModel).toBe("gemini-3.1-pro-preview");
    expect(JSON.stringify(savedA)).not.toContain(keyA);

    // Server-side decryption returns key for User A only
    expect(repoA.getUserGeminiConfig()).toEqual({
      apiKey: keyA,
      model: "gemini-3.1-pro-preview",
    });

    // User B cannot see User A's key
    expect(repoB.getUserAiSettingsPublic().hasGeminiKey).toBe(false);
    expect(repoB.getUserGeminiConfig()).toBeNull();

    // Exporting User A's data never includes raw or encrypted API key
    const exportedJson = JSON.stringify(repoA.exportAllUserData());
    expect(exportedJson).not.toContain(keyA);
    expect(exportedJson).not.toContain("geminiApiKeyEnc");
    expect(exportedJson).toContain("AIza••••9999");

    // Updating only the model preserves User A's encrypted key
    const updatedModelOnly = repoA.saveUserAiSettings({
      geminiModel: "gemini-3.8-flash",
    });
    expect(updatedModelOnly.hasGeminiKey).toBe(true);
    expect(updatedModelOnly.geminiModel).toBe("gemini-3.8-flash");
    expect(repoA.getUserGeminiConfig()?.apiKey).toBe(keyA);

    // Deleting User A's settings clears key cleanly
    const afterDelete = repoA.deleteUserAiSettings();
    expect(afterDelete.hasGeminiKey).toBe(false);
    expect(repoA.getUserGeminiConfig()).toBeNull();
  });

  it("curates latest Gemini models and filters/sorts live Google API models", async () => {
    expect(CURATED_GEMINI_MODELS.some((m) => m.id === DEFAULT_GEMINI_MODEL)).toBe(true);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          models: [
            {
              name: "models/gemini-2.5-flash",
              displayName: "Gemini 2.5 Flash",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-embedding-2",
              displayName: "Gemini Embedding 2",
              supportedGenerationMethods: ["embedContent"],
            },
            {
              name: "models/imagen-3.0-generate",
              displayName: "Imagen 3",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-3.1-pro-preview",
              displayName: "Gemini 3.1 Pro Preview",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-3.8-flash",
              displayName: "Gemini 3.8 Flash",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
        }),
      })
    );

    const liveRes = await fetchLiveGeminiModels("AIzaSyFakeValidTestKey123456");
    expect(liveRes.keyValid).toBe(true);
    expect(liveRes.source).toBe("live");
    const ids = liveRes.models.map((m) => m.id);
    expect(ids).toEqual([
      "gemini-2.5-flash",
      "gemini-3.1-pro-preview",
      "gemini-3.8-flash",
    ]);
    expect(ids).not.toContain("gemini-embedding-2");
    expect(ids).not.toContain("imagen-3.0-generate");
  });

  it("returns friendly Arabic error on invalid key without leaking key", async () => {
    const badKey = "AIzaSyBadKeyDoNotLeak1234567890";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () => JSON.stringify({ error: { message: "API key not valid." } }),
      })
    );

    const res = await fetchLiveGeminiModels(badKey);
    expect(res.keyValid).toBe(false);
    expect(res.source).toBe("curated");
    expect(res.message).toContain("غير صحيح");
    expect(res.message).not.toContain(badKey);
  });

  it("prioritizes per-user Gemini config in provider detection, model resolution, and live calls", async () => {
    const userConfig = {
      apiKey: "AIzaSyUserOwnedKey9876543210",
      model: "gemini-3.1-pro-preview",
    };

    expect(detectConfiguredProvider(null)).toBe("mock");
    expect(detectConfiguredProvider(userConfig)).toBe("gemini");
    expect(resolveModelName("gemini", "fast", userConfig)).toBe("gemini-3.1-pro-preview");
    expect(resolveModelName("gemini", "strong", { apiKey: userConfig.apiKey })).toBe(
      DEFAULT_GEMINI_MODEL
    );

    let calledUrl = "";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementationOnce(async (url: string) => {
        calledUrl = url;
        return {
          ok: true,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: JSON.stringify({ ok: true }) }] } }],
            usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 },
          }),
        };
      })
    );

    const result = await generateStructuredWithRetry({
      provider: "gemini",
      tier: "strong",
      systemPrompt: "Return JSON",
      userPrompt: "Test",
      schema: z.object({ ok: z.boolean() }),
      userConfig,
    });

    expect(calledUrl).toContain("/models/gemini-3.1-pro-preview:generateContent");
    expect(calledUrl).toContain(`key=${userConfig.apiKey}`);
    expect(result.data).toEqual({ ok: true });
    expect(result.model).toBe("gemini-3.1-pro-preview");
  });
});
