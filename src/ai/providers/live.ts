import { z } from "zod";
import { estimateCallCostUsd } from "../cost";
import { DEFAULT_GEMINI_MODEL, formatGeminiApiErrorArabic } from "../gemini-models";
import type { ModelTier } from "../types";

export type LiveProviderName = "gemini" | "openai" | "anthropic";

export interface UserAIConfig {
  apiKey?: string;
  model?: string | null;
}

export function detectConfiguredProvider(userConfig?: UserAIConfig | null): LiveProviderName | "mock" {
  if (userConfig?.apiKey && userConfig.apiKey.trim().length > 0) return "gemini";

  const configured = (process.env.AI_PROVIDER || "").toLowerCase();
  if (configured === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (configured === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (configured === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";

  // Auto-detect if AI_PROVIDER is not pinned to mock
  if (configured !== "mock") {
    if (process.env.GEMINI_API_KEY) return "gemini";
    if (process.env.OPENAI_API_KEY) return "openai";
    if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  }
  return "mock";
}

export function resolveModelName(
  provider: LiveProviderName,
  tier: ModelTier,
  userConfig?: UserAIConfig | null
): string {
  if (provider === "gemini" && userConfig?.apiKey) {
    if (userConfig.model && userConfig.model.trim().length > 0) {
      return userConfig.model.trim();
    }
    return DEFAULT_GEMINI_MODEL;
  }

  if (tier === "fast" && process.env.AI_MODEL_FAST) return process.env.AI_MODEL_FAST;
  if (tier === "strong" && process.env.AI_MODEL_STRONG) return process.env.AI_MODEL_STRONG;

  if (provider === "gemini") {
    return tier === "fast" ? "gemini-2.5-flash" : "gemini-2.5-pro";
  }
  if (provider === "openai") {
    return tier === "fast" ? "gpt-4o-mini" : "gpt-4o";
  }
  return tier === "fast" ? "claude-3-5-haiku-latest" : "claude-sonnet-4-20250514";
}

export class ProviderCallError extends Error {
  status?: number;
  retryable: boolean;
  timedOut: boolean;
  constructor(message: string, opts: { status?: number; retryable?: boolean; timedOut?: boolean } = {}) {
    super(message);
    this.name = "ProviderCallError";
    this.status = opts.status;
    this.retryable = opts.retryable ?? false;
    this.timedOut = opts.timedOut ?? false;
  }
}

const RETRYABLE_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

export function fallbackModelName(provider: LiveProviderName, primary: string): string {
  if (provider === "gemini") {
    return primary === "gemini-2.5-flash" ? "gemini-2.5-flash-lite" : "gemini-2.5-flash";
  }
  if (provider === "openai") return primary === "gpt-4o-mini" ? "gpt-4o" : "gpt-4o-mini";
  return primary === "claude-3-5-haiku-latest"
    ? "claude-sonnet-4-20250514"
    : "claude-3-5-haiku-latest";
}

function wrapFetchError(provider: LiveProviderName, err: unknown): ProviderCallError {
  if (err instanceof ProviderCallError) return err;
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err);
  const timedOut =
    name === "TimeoutError" ||
    name === "AbortError" ||
    /aborted|timeout|timed out/i.test(msg);
  const label = provider === "gemini" ? "Gemini" : provider === "openai" ? "OpenAI" : "Anthropic";
  return new ProviderCallError(
    timedOut
      ? `خدمة ${label} أخدت وقت طويل ومردّتش. جرّب تاني، أو اختار موديل Flash أسرع من الإعدادات.`
      : `تعذر الاتصال بخدمة ${label} حالياً. جرّب تاني بعد شوية.`,
    { retryable: true, timedOut }
  );
}

async function callProviderRaw(params: {
  provider: LiveProviderName;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  apiKeyOverride?: string;
  timeoutMs: number;
}): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const { provider, model, systemPrompt, userPrompt, apiKeyOverride, timeoutMs } = params;
  try {
    if (provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.7,
        }),
      });
      if (!res.ok) {
        await res.text().catch(() => "");
        throw new ProviderCallError(
          res.status >= 500
            ? `خدمة OpenAI مشغولة مؤقتاً دلوقتي (${res.status}). جرّب تاني بعد شوية.`
            : `خطأ من OpenAI API (${res.status}).`,
          { status: res.status, retryable: RETRYABLE_STATUSES.has(res.status) }
        );
      }
      const json = await res.json();
      return {
        text: json.choices?.[0]?.message?.content ?? "{}",
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0,
      };
    }

    if (provider === "gemini") {
      const geminiKey = (apiKeyOverride || process.env.GEMINI_API_KEY || "").trim();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(url, {
        method: "POST",
        signal: AbortSignal.timeout(timeoutMs),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.35,
            maxOutputTokens: 8192,
          },
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new ProviderCallError(formatGeminiApiErrorArabic(res.status, errBody), {
          status: res.status,
          retryable: RETRYABLE_STATUSES.has(res.status),
        });
      }
      const json = await res.json();
      const candidate = json.candidates?.[0];
      const text =
        candidate?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") || "{}";
      if (candidate?.finishReason === "MAX_TOKENS") {
        throw new ProviderCallError("نتيجة الموديل اتقطعت قبل ما تكمل.", {
          retryable: true,
        });
      }
      return {
        text,
        inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
      };
    }

    // Anthropic
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY || "",
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: `${systemPrompt}\nReturn valid JSON only without markdown fences.`,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });
    if (!res.ok) {
      await res.text().catch(() => "");
      throw new ProviderCallError(
        res.status >= 500
          ? `خدمة Anthropic مشغولة مؤقتاً دلوقتي (${res.status}). جرّب تاني بعد شوية.`
          : `خطأ من Anthropic API (${res.status}).`,
        { status: res.status, retryable: RETRYABLE_STATUSES.has(res.status) }
      );
    }
    const json = await res.json();
    const text = json.content?.[0]?.text ?? "{}";
    return {
      text,
      inputTokens: json.usage?.input_tokens ?? 0,
      outputTokens: json.usage?.output_tokens ?? 0,
    };
  } catch (err) {
    throw wrapFetchError(provider, err);
  }
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim().replace(/^\uFEFF/, "");
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  const body = fenced ? fenced[1].trim() : trimmed;
  const starts = [body.indexOf("{"), body.indexOf("[")].filter((i) => i >= 0);
  if (!starts.length) return body;
  const start = Math.min(...starts);
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") {
      stack.pop();
      if (!stack.length) return body.slice(start, i + 1);
    }
  }
  // Truncated output: close the open string/containers so salvageable
  // complete fields can still validate instead of failing outright.
  let repaired = body.slice(start);
  if (inString) repaired += '"';
  repaired = repaired.replace(/,\s*$/, "").replace(/:\s*$/, ": null");
  while (stack.length) repaired += stack.pop() === "{" ? "}" : "]";
  return repaired;
}

export function parseModelJson(raw: string): unknown {
  const extracted = extractJsonString(raw);
  const candidates = [
    extracted,
    extracted.replace(/,\s*([}\]])/g, "$1"),
    extracted
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/,\s*([}\]])/g, "$1"),
    extracted.replace(/'([^'\\]*)'\s*:/g, '"$1":').replace(/,\s*([}\]])/g, "$1"),
  ];
  let lastError: unknown;
  for (const candidate of [...new Set(candidates)]) {
    try {
      return JSON.parse(candidate);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Invalid model JSON");
}

const sleep = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

export async function generateStructuredWithRetry<T>(params: {
  provider: LiveProviderName;
  tier: ModelTier;
  systemPrompt: string;
  userPrompt: string;
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  /** Exact JSON shape the model must return; included in every attempt. */
  schemaHint?: string;
  userConfig?: UserAIConfig | null;
  /** Base delay before a same-model retry; tests pass 0. */
  retryDelayMs?: number;
  /** Per-attempt timeout override; tests may shrink it. */
  timeoutMs?: number;
  /** Overall pipeline deadline (epoch ms); caps every attempt/retry. */
  deadlineAt?: number;
  /** Stage name for structured duration/model/error logging. */
  stage?: string;
}): Promise<{
  data: T;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
}> {
  const primaryModel = resolveModelName(params.provider, params.tier, params.userConfig);
  const fallbackModel = fallbackModelName(params.provider, primaryModel);
  const start = Date.now();
  let totalIn = 0;
  let totalOut = 0;
  const schemaInstruction = params.schemaHint
    ? `\n\nReturn ONLY one JSON object with EXACTLY this shape (same field names and enum values, no markdown, no extra text):\n${params.schemaHint}`
    : "";
  let currentPrompt = params.userPrompt + schemaInstruction;
  let lastError: string | null = null;

  // Attempt plan: primary -> (retry primary on 503/429/5xx, or straight to
  // the fallback model on timeout) -> fallback model. Schema-validation
  // failures get one corrected-prompt retry. Hard cap of 4 calls so a
  // single pipeline stage cannot eat the whole server time budget.
  const firstTimeout = params.timeoutMs ?? (params.tier === "strong" ? 120000 : 60000);
  const retryTimeout = firstTimeout;
  const baseDelay = params.retryDelayMs ?? 800;

  let model = primaryModel;
  let retriedPrimary = false;
  let usedFallback = false;
  let validationRetries = 0;

  for (let attempt = 0; attempt < 5; attempt++) {
    const remainingMs = params.deadlineAt ? params.deadlineAt - Date.now() : Infinity;
    if (remainingMs <= 0) {
      console.error(JSON.stringify({ stage: params.stage ?? "generate", model, durationMs: Date.now() - start, error: "deadline_exceeded" }));
      throw new ProviderCallError("التوليد عدّى الحد الأقصى للوقت. جرّب تاني أو اختار موديل Flash أسرع؛ مدخلاتك محفوظة.", { retryable: true, timedOut: true });
    }
    let raw: { text: string; inputTokens: number; outputTokens: number };
    try {
      raw = await callProviderRaw({
        provider: params.provider,
        model,
        systemPrompt: params.systemPrompt,
        userPrompt: currentPrompt,
        apiKeyOverride: params.provider === "gemini" ? params.userConfig?.apiKey : undefined,
        timeoutMs: Math.min(attempt === 0 ? firstTimeout : retryTimeout, Math.max(1000, remainingMs)),
      });
    } catch (err) {
      const callErr = wrapFetchError(params.provider, err);
      console.error(JSON.stringify({ stage: params.stage ?? "generate", model, durationMs: Date.now() - start, attempt, error: callErr.message }));
      lastError = callErr.message;
      if (!callErr.retryable) throw callErr;
      if (!usedFallback && model === primaryModel && !callErr.timedOut && !retriedPrimary) {
        // Transient 503/429/5xx: one quick retry on the same model.
        retriedPrimary = true;
        await sleep(baseDelay);
        continue;
      }
      if (!usedFallback) {
        // Timeout, or the same-model retry also failed: switch models.
        usedFallback = true;
        model = fallbackModel;
        await sleep(Math.round(baseDelay / 2));
        continue;
      }
      // Fallback also failed transiently: final, honest Arabic message.
      throw new ProviderCallError(
        callErr.timedOut
          ? "التوليد أخد وقت طويل حتى بعد إعادة المحاولة بموديل احتياطي أسرع. جرّب تاني بعد شوية، ومدخلاتك محفوظة زي ما هي."
          : "خدمة الذكاء الاصطناعي مشغولة مؤقتاً حتى بعد إعادة المحاولة بموديل احتياطي. جرّب تاني بعد شوية، ومدخلاتك محفوظة زي ما هي.",
        { status: callErr.status, retryable: true, timedOut: callErr.timedOut }
      );
    }
    totalIn += raw.inputTokens;
    totalOut += raw.outputTokens;

    try {
      const parsed = parseModelJson(raw.text);
      const validated = params.schema.parse(parsed);
      console.info(JSON.stringify({ stage: params.stage ?? "generate", model, durationMs: Date.now() - start, attempt }));
      return {
        data: validated,
        model,
        inputTokens: totalIn,
        outputTokens: totalOut,
        costUsd: estimateCallCostUsd(model, totalIn, totalOut),
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (validationRetries >= 2) break;
      validationRetries++;
      // A newer/preview model that cannot hold the schema gets replaced by
      // the stable fallback immediately; a stable primary gets one corrected
      // retry first, then the fallback.
      if (!usedFallback && (model !== DEFAULT_GEMINI_MODEL || validationRetries >= 2)) {
        usedFallback = true;
        model = fallbackModel;
      }
      currentPrompt = `${params.userPrompt}${schemaInstruction}\n\nYour previous reply was not valid for this schema. Validation error (fix every item):\n${lastError.slice(0, 2000)}\nPrevious reply:\n${raw.text.slice(0, 6000)}\nReturn a corrected, complete JSON object only. Keep the same ideas where possible, shorten long text if needed, and do not omit any required field.`;
    }
  }

  throw new Error(
    "الموديل رجّع نتيجة مش مظبوطة حتى بعد إعادة المحاولة. جرّب تاني، أو اختار موديل تاني من الإعدادات."
  );
}
