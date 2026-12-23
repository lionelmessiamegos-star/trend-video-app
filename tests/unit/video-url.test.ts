import { describe, expect, it } from "vitest";
import {
  assertPublicHttpsUrl,
  extractOgVideoUrl,
  isPrivateIp,
  mediaMimeFromUrl,
  youtubeVideoId,
} from "@/lib/video-url";

describe("video link analysis helpers", () => {
  it("recognizes YouTube watch/shorts/youtu.be links only", () => {
    expect(youtubeVideoId("https://www.youtube.com/watch?v=abcDEF123_-")).toBe("abcDEF123_-");
    expect(youtubeVideoId("https://youtube.com/shorts/abcDEF123_-?si=x")).toBe("abcDEF123_-");
    expect(youtubeVideoId("https://youtu.be/abcDEF123_-")).toBe("abcDEF123_-");
    expect(youtubeVideoId("https://www.tiktok.com/@x/video/123")).toBeNull();
    expect(youtubeVideoId("not a url")).toBeNull();
  });

  it("blocks private targets (SSRF)", async () => {
    expect(isPrivateIp("10.0.0.5")).toBe(true);
    expect(isPrivateIp("192.168.1.1")).toBe(true);
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    await expect(assertPublicHttpsUrl("https://127.0.0.1/v.mp4")).rejects.toThrow();
    await expect(assertPublicHttpsUrl("http://example.com/v.mp4")).rejects.toThrow();
    await expect(assertPublicHttpsUrl("https://localhost/v.mp4")).rejects.toThrow();
  });

  it("extracts og:video and media mime", () => {
    const html = `<meta property="og:video:secure_url" content="https://cdn.example.com/v.mp4?a=1&amp;b=2">`;
    expect(extractOgVideoUrl(html, "https://example.com/watch")).toBe("https://cdn.example.com/v.mp4?a=1&b=2");
    expect(extractOgVideoUrl("<html></html>", "https://example.com")).toBeNull();
    expect(mediaMimeFromUrl("https://cdn.example.com/v.webm?x=1")).toBe("video/webm");
    expect(mediaMimeFromUrl("https://example.com/page")).toBeNull();
  });
});
