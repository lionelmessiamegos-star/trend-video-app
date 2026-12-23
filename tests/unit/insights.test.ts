import { describe, expect, it } from "vitest";
import { computeResultsInsights } from "@/lib/insights";

function makeResult(idx: number, platform: "tiktok" | "youtube_shorts", views: number) {
  return {
    id: `res-${idx}`,
    userId: "u1",
    profileId: "p1",
    ideaId: `i-${idx}`,
    platform,
    views,
    avgWatchTimeSec: 18,
    completionRate: 62,
    likes: 50,
    shares: 10,
    saves: 20,
    comments: 5,
    follows: 4,
    recordedAt: Date.now(),
  };
}

describe("Results Insights Sample-Size Honesty Guard", () => {
  it("refuses to draw conclusions when fewer than 5 results exist and states sample size", () => {
    const oneVideo = computeResultsInsights([makeResult(1, "tiktok", 50000)]);
    expect(oneVideo.hasEnoughData).toBe(false);
    expect(oneVideo.sampleSize).toBe(1);
    expect(oneVideo.avgViews).toBeNull();
    expect(oneVideo.messageAr).toContain("1");
    expect(oneVideo.messageAr).toContain("5");

    const fourVideos = computeResultsInsights([
      makeResult(1, "tiktok", 1000),
      makeResult(2, "tiktok", 2000),
      makeResult(3, "youtube_shorts", 3000),
      makeResult(4, "youtube_shorts", 4000),
    ]);
    expect(fourVideos.hasEnoughData).toBe(false);
    expect(fourVideos.sampleSize).toBe(4);
  });

  it("computes honest averages and states sample size when n >= 5", () => {
    const fiveVideos = computeResultsInsights([
      makeResult(1, "tiktok", 2000),
      makeResult(2, "tiktok", 4000),
      makeResult(3, "youtube_shorts", 6000),
      makeResult(4, "youtube_shorts", 8000),
      makeResult(5, "youtube_shorts", 10000),
    ]);
    expect(fiveVideos.hasEnoughData).toBe(true);
    expect(fiveVideos.sampleSize).toBe(5);
    expect(fiveVideos.avgViews).toBe(6000);
    expect(fiveVideos.messageAr).toContain("n = 5");
    expect(fiveVideos.bestPlatform?.platform).toBe("يوتيوب شورتس");
    expect(fiveVideos.bestPlatform?.sampleCount).toBe(3);
  });
});
