import { afterEach, describe, expect, it, vi } from "vitest";
import {
  aggregateTrendingSounds,
  analyzeGeminiVideo,
  forwardGeminiChunk,
  startGeminiUpload,
} from "@/ai/video-analysis";
import { GeneratedIdeaSchema, VideoAudioAnalysisSchema } from "@/ai/types";

afterEach(() => vi.unstubAllGlobals());

describe("audio understanding", () => {
  it("aggregates repeated sounds and never invents", () => {
    const mk = (soundName: string, at: number) => ({
      fileName: "v.mp4",
      createdAt: at,
      analysisJson: JSON.stringify({
        music: { present: true, soundName, description: "بيانو هادي", genreAndMood: "هادي" },
      }),
    });
    const sounds = aggregateTrendingSounds([mk("صوت أ", 1), mk("صوت أ", 2), mk("", 3)], [
      { title: "صوت ب", description: "", lastSeenAt: 4 },
    ]);
    expect(sounds[0]).toMatchObject({ name: "صوت أ", count: 2 });
    expect(sounds.find((s) => s.name === "بيانو هادي")?.count).toBe(1);
    expect(aggregateTrendingSounds([], [])).toEqual([]);
  });

  it("parses a tolerant analysis and idea audio plan", () => {
    const a = VideoAudioAnalysisSchema.parse({
      summary: "فيديو",
      transcript: [{ startSec: "0", endSec: "2", text: "أهلا" }],
      music: { present: "نعم", soundName: "", description: "بيانو" },
    });
    expect(a.transcript[0].text).toBe("أهلا");
    expect(a.music.present).toBe(true);
    const idea = GeneratedIdeaSchema.parse({ title: "فكرة", hooks: ["أ", "ب", "ج"] });
    expect(idea.audioPlan.whatToSay.length).toBeGreaterThan(3);
    expect(idea.audioPlan.soundEffects).toEqual([]);
  });

  it("uploads via resumable session and analyzes with fileData, key server-side", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url.includes("/upload/")) {
          return new Response("{}", {
            status: 200,
            headers: { "x-goog-upload-url": "https://upload.example/session" },
          });
        }
        if (url === "https://upload.example/session") {
          return Response.json({
            file: { name: "files/abc", uri: "https://files/abc", mimeType: "video/mp4", state: "PROCESSING" },
          });
        }
        return Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "ملخص",
                      transcript: [{ startSec: 0, endSec: 1, text: "سلام" }],
                      spokenHook: "سلام",
                      music: { present: false, soundName: "", description: "" },
                    }),
                  },
                ],
              },
            },
          ],
        });
      })
    );
    const uploadUrl = await startGeminiUpload({
      apiKey: "test-key",
      fileName: "v.mp4",
      mimeType: "video/mp4",
      sizeBytes: 4,
    });
    const file = await forwardGeminiChunk({
      uploadUrl,
      offset: 0,
      chunk: Buffer.from("data"),
      finalize: true,
    });
    expect(file?.uri).toBe("https://files/abc");
    const { analysis } = await analyzeGeminiVideo({
      apiKey: "test-key",
      model: "gemini-2.5-flash",
      fileUri: file!.uri,
      mimeType: "video/mp4",
    });
    expect(analysis.spokenHook).toBe("سلام");
    const genBody = JSON.parse(String(calls.at(-1)?.init?.body));
    expect(genBody.contents[0].parts[0].fileData.fileUri).toBe("https://files/abc");
  });
});
