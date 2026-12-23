import { lookup } from "node:dns/promises";
import net from "node:net";

/** Helpers for "حلّل فيديو بالرابط": YouTube goes to Gemini directly,
 * other links must resolve to a public direct media file we can fetch. */

export function youtubeVideoId(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") {
    const id = u.pathname.split("/").filter(Boolean)[0];
    return id && /^[\w-]{6,}$/.test(id) ? id : null;
  }
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const v = u.searchParams.get("v");
    if (v && /^[\w-]{6,}$/.test(v)) return v;
    const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{6,})/);
    return m ? m[1] : null;
  }
  return null;
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 169 && b === 254) || a >= 224;
  }
  const lower = ip.toLowerCase();
  return lower === "::1" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd");
}

/** Reject non-https, credentials, and hosts resolving to private IPs (SSRF). */
export async function assertPublicHttpsUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error("الرابط مش صالح. الصق رابط فيديو كامل يبدأ بـ https://"); }
  if (u.protocol !== "https:") throw new Error("الرابط لازم يبدأ بـ https://");
  if (u.username || u.password) throw new Error("الرابط اللي فيه اسم مستخدم أو كلمة سر مش مقبول.");
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("الرابط ده مش عام ومش هنقدر نوصله.");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("الرابط ده مش عام ومش هنقدر نوصله.");
    return u;
  }
  const records = await lookup(host, { all: true }).catch(() => []);
  if (records.length === 0 || records.some((r) => isPrivateIp(r.address))) {
    throw new Error("مش قادرين نوصل للرابط ده. اتأكد إنه عام وشغال.");
  }
  return u;
}

/** Pull a direct media URL out of a page's OpenGraph/Twitter meta tags. */
export function extractOgVideoUrl(html: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:video(?::secure_url|:url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:video(?::secure_url|:url)?["']/i,
    /<meta[^>]+name=["']twitter:player:stream["'][^>]+content=["']([^"']+)["']/i,
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) {
      try { return new URL(m[1].replace(/&amp;/g, "&"), baseUrl).toString(); } catch { /* keep looking */ }
    }
  }
  return null;
}

export const MEDIA_MIME_BY_EXT: Record<string, string> = {
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
  mkv: "video/x-matroska", mpeg: "video/mpeg", mpg: "video/mpeg",
  mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav", ogg: "audio/ogg",
};

export function mediaMimeFromUrl(raw: string): string | null {
  try {
    const ext = new URL(raw).pathname.split(".").pop()?.toLowerCase() ?? "";
    return MEDIA_MIME_BY_EXT[ext] ?? null;
  } catch { return null; }
}
