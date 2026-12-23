/**
 * Client-side helper for POST /api/ideas/generate.
 * Guarantees the user only ever sees an Arabic message: browser abort
 * errors ("The operation was aborted due to timeout"), non-JSON server
 * responses (e.g. a platform timeout page), and English error strings
 * are all mapped to a clear Arabic retry message.
 */

export const GENERATE_TIMEOUT_ARABIC =
  "التوليد أخد وقت طويل وانقطع. مدخلاتك محفوظة زي ما هي؛ جرّب تاني أو اختار موديل Flash أسرع من الإعدادات.";

export function arabicGenerateError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (
    name === "TimeoutError" ||
    name === "AbortError" ||
    /aborted|timeout|timed out/i.test(msg)
  ) {
    return GENERATE_TIMEOUT_ARABIC;
  }
  // Already-Arabic messages from the server pass through unchanged.
  if (/[\u0600-\u06FF]/.test(msg)) return msg;
  if (/failed to fetch|network/i.test(msg)) {
    return "تعذر الاتصال بالسيرفر. اتأكد من النت وجرّب تاني؛ مدخلاتك محفوظة.";
  }
  return "حصل خطأ أثناء التوليد. جرّب تاني بعد شوية؛ مدخلاتك محفوظة زي ما هي.";
}

export async function postGenerateIdeas<T = Record<string, unknown>>(
  body: Record<string, unknown>
): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/ideas/generate", {
      method: "POST",
      signal: AbortSignal.timeout(295000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(arabicGenerateError(err));
  }

  const text = await res.text().catch(() => "");
  let json: { error?: string } & Record<string, unknown>;
  try {
    json = JSON.parse(text);
  } catch {
    // Platform timeout / HTML error page instead of JSON.
    throw new Error(
      res.status >= 500
        ? GENERATE_TIMEOUT_ARABIC
        : "حصل خطأ أثناء التوليد. جرّب تاني بعد شوية؛ مدخلاتك محفوظة زي ما هي."
    );
  }
  if (!res.ok) {
    throw new Error(arabicGenerateError(new Error(json.error || "تعذر توليد الأفكار")));
  }
  return json as T;
}
