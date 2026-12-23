import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { googleTrendsRssPlugin } from "@/trends/plugins/google-trends-rss";
import { googleNewsRssPlugin } from "@/trends/plugins/google-news-rss";
import { wikimediaPageviewsPlugin } from "@/trends/plugins/wikimedia-pageviews";
import { youtubePublicPlugin } from "@/trends/plugins/youtube-public";
import { youtubeDataApiPlugin } from "@/trends/plugins/youtube-data-api";
import { paidSocialStubPlugin } from "@/trends/plugins/paid-social-stub";
import { runTrendCollection } from "@/trends/collector";
import { getDb, resetDbConnectionForTests } from "@/db";
import { seedDatabase } from "@/db/seed";
import { trends } from "@/db/schema";

const GOOGLE_TRENDS_RSS_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:ht="https://trends.google.com/trending/rss" version="2.0">
  <channel>
    <item>
      <title>مباراة الأهلي اليوم</title>
      <ht:approx_traffic>50,000+</ht:approx_traffic>
      <pubDate>Wed, 16 Dec 2026 08:00:00 +0200</pubDate>
      <link>https://trends.google.com/trending/rss?geo=EG</link>
      <ht:news_item>
        <ht:news_item_title>موعد مباراة الأهلي والقنوات الناقلة</ht:news_item_title>
        <ht:news_item_url>https://example.com/ahly-match</ht:news_item_url>
      </ht:news_item>
    </item>
    <item>
      <title>سعر الذهب عيار 21 &lt;script&gt;alert(1)&lt;/script&gt;</title>
      <ht:approx_traffic>20,000+</ht:approx_traffic>
      <pubDate>Wed, 16 Dec 2026 07:30:00 +0200</pubDate>
      <link>https://trends.google.com/trending/rss?geo=EG</link>
    </item>
  </channel>
</rss>`;

const GOOGLE_NEWS_RSS_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>افتتاح معرض القاهرة الدولي للكتاب 2027 - الأهرام</title>
      <link>https://example.com/cairo-book-fair</link>
      <pubDate>Wed, 16 Dec 2026 09:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const WIKIMEDIA_FIXTURE = JSON.stringify({
  items: [
    {
      project: "ar.wikipedia",
      articles: [
        { article: "الصفحة_الرئيسة", views: 31000, rank: 1 },
        { article: "خاص:بحث", views: 15000, rank: 2 },
        { article: "النادي_الأهلي_(مصر)", views: 12400, rank: 3 },
        { article: "الذكاء_الاصطناعي", views: 9800, rank: 4 },
      ],
    },
  ],
});

const YOUTUBE_RSS_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
  <title>قناة طبخ مصرية</title>
  <entry>
    <yt:videoId>vid1</yt:videoId>
    <title>أسرع سندوتش شاورما بيتي في 5 دقايق</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=vid1"/>
    <published>2026-12-16T07:00:00+00:00</published>
    <media:group>
      <media:community><media:statistics views="120000"/></media:community>
    </media:group>
  </entry>
  <entry>
    <yt:videoId>vid2</yt:videoId>
    <title>فيديو عادي 1</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=vid2"/>
    <published>2026-12-14T07:00:00+00:00</published>
    <media:group>
      <media:community><media:statistics views="10000"/></media:community>
    </media:group>
  </entry>
  <entry>
    <yt:videoId>vid3</yt:videoId>
    <title>فيديو عادي 2</title>
    <link rel="alternate" href="https://www.youtube.com/watch?v=vid3"/>
    <published>2026-12-12T07:00:00+00:00</published>
    <media:group>
      <media:community><media:statistics views="9000"/></media:community>
    </media:group>
  </entry>
</feed>`;

const YOUTUBE_API_FIXTURE = JSON.stringify({
  items: [
    {
      id: "yt-pop-1",
      snippet: {
        title: "ملخص مباراة اليوم",
        channelTitle: "Kora Plus",
        publishedAt: "2026-12-16T08:00:00Z",
      },
      statistics: { viewCount: "450000" },
    },
  ],
});

describe("Trend Source Plug-ins Integration (Recorded Fixtures)", () => {
  let tmpDbPath = "";

  beforeEach(() => {
    tmpDbPath = path.join(os.tmpdir(), `trendshot-int-${crypto.randomUUID()}.db`);
    process.env.DATABASE_URL = tmpDbPath;
    resetDbConnectionForTests();
    seedDatabase();
  });

  afterEach(() => {
    resetDbConnectionForTests();
    delete process.env.YOUTUBE_API_KEY;
    if (tmpDbPath && fs.existsSync(tmpDbPath)) fs.unlinkSync(tmpDbPath);
  });

  it("normalizes Google Trends RSS and sanitizes embedded HTML/script tags", async () => {
    const signals = await googleTrendsRssPlugin.fetchAndNormalize({ geo: "EG" }, async () =>
      new Response(GOOGLE_TRENDS_RSS_FIXTURE, { status: 200 })
    );
    expect(signals).toHaveLength(2);
    expect(signals[0].title).toBe("مباراة الأهلي اليوم");
    expect(signals[0].metricValue).toBe(50000);
    expect(signals[1].title).not.toContain("<script>");
    expect(signals[0].dataOrigin).toBe("real");
  });

  it("normalizes Google News Arabic RSS and separates publisher", async () => {
    const signals = await googleNewsRssPlugin.fetchAndNormalize(
      { hl: "ar", gl: "EG", ceid: "EG:ar" },
      async () => new Response(GOOGLE_NEWS_RSS_FIXTURE, { status: 200 })
    );
    expect(signals).toHaveLength(1);
    expect(signals[0].title).toBe("افتتاح معرض القاهرة الدولي للكتاب 2027");
    expect(signals[0].metricLabel).toContain("الأهرام");
  });

  it("normalizes Wikimedia Top Pageviews and filters special/main pages", async () => {
    const signals = await wikimediaPageviewsPlugin.fetchAndNormalize(
      { project: "ar.wikipedia.org" },
      async () => new Response(WIKIMEDIA_FIXTURE, { status: 200 })
    );
    expect(signals).toHaveLength(2);
    expect(signals.map((s) => s.title)).not.toContain("الصفحة الرئيسة");
    expect(signals[0].title).toBe("النادي الأهلي (مصر)");
  });

  it("detects channel outlier videos in YouTube Public RSS", async () => {
    const signals = await youtubePublicPlugin.fetchAndNormalize(
      { channels: ["UC_TEST"] },
      async () => new Response(YOUTUBE_RSS_FIXTURE, { status: 200 })
    );
    expect(signals).toHaveLength(3);
    expect(signals[0].description).toContain("متفوق على متوسط القناة");
    expect(signals[0].metricLabel).toContain("أعلى من المتوسط");
  });

  it("fetches YouTube Data API v3 when key is present and disables cleanly when absent", async () => {
    await expect(youtubeDataApiPlugin.fetchAndNormalize({ regionCode: "EG" })).rejects.toThrow();

    process.env.YOUTUBE_API_KEY = "fake-test-key";
    const signals = await youtubeDataApiPlugin.fetchAndNormalize({ regionCode: "EG" }, async () =>
      new Response(YOUTUBE_API_FIXTURE, { status: 200 })
    );
    expect(signals).toHaveLength(1);
    expect(signals[0].title).toBe("ملخص مباراة اليوم");
  });

  it("keeps paid social provider switched off by default", async () => {
    const health = await paidSocialStubPlugin.healthCheck({});
    expect(health.ok).toBe(false);
    await expect(paidSocialStubPlugin.fetchAndNormalize({})).rejects.toThrow();
  });

  it("isolates a failing source so healthy sources still ingest & deduplicate", async () => {
    const mockFetch: typeof fetch = async (input) => {
      const u = String(input);
      if (u.includes("trends.google.com")) {
        return new Response("Upstream Down", { status: 503 }); // Broken source!
      }
      if (u.includes("news.google.com")) {
        return new Response(GOOGLE_NEWS_RSS_FIXTURE, { status: 200 });
      }
      if (u.includes("wikimedia.org")) {
        return new Response(WIKIMEDIA_FIXTURE, { status: 200 });
      }
      return new Response("", { status: 404 });
    };

    const summary = await runTrendCollection({
      sourceIds: ["google_trends_rss", "google_news_rss", "wikimedia_pageviews"],
      force: true,
      fetchImpl: mockFetch,
    });

    expect(summary.failedSources).toHaveLength(1);
    expect(summary.failedSources[0].sourceId).toBe("google_trends_rss");
    expect(summary.succeededSources).toBe(2);
    expect(summary.totalCreated).toBe(3); // 1 news + 2 wikipedia

    const realTrends = getDb().select().from(trends).all().filter((t) => t.dataOrigin === "real");
    expect(realTrends.length).toBe(3);
  });
});
