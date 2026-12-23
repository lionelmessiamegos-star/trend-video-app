import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, knowledgeEntries } from "@/db/schema";

interface OfficialDocTarget {
  id: string;
  platform: "tiktok" | "instagram_reels" | "youtube_shorts" | "facebook_reels";
  label: string;
  url: string;
}

const OFFICIAL_TARGETS: OfficialDocTarget[] = [
  {
    id: "tiktok_transparency",
    platform: "tiktok",
    label: "TikTok Transparency Center — Recommendation System",
    url: "https://www.tiktok.com/transparency/en/recommendation-system/",
  },
  {
    id: "youtube_shorts_help",
    platform: "youtube_shorts",
    label: "YouTube Shorts Help Documentation",
    url: "https://support.google.com/youtube/answer/10343433",
  },
  {
    id: "instagram_creators",
    platform: "instagram_reels",
    label: "Instagram Creators Official Guidance",
    url: "https://creators.instagram.com/",
  },
];

export interface KnowledgeCheckReport {
  checkedAt: string;
  targetsChecked: number;
  reachable: number;
  changesDetected: number;
  pendingCreated: number;
  details: Array<{
    id: string;
    platform: string;
    status: "unchanged" | "changed" | "baseline_saved" | "unreachable";
    httpStatus?: number;
    error?: string;
  }>;
}

export async function checkOfficialKnowledgeSources(
  fetchImpl: typeof fetch = fetch
): Promise<KnowledgeCheckReport> {
  const db = getDb();
  const now = Date.now();
  const details: KnowledgeCheckReport["details"] = [];
  let reachable = 0;
  let changesDetected = 0;
  let pendingCreated = 0;

  for (const target of OFFICIAL_TARGETS) {
    const settingKey = `kb_doc_hash_${target.id}`;
    const prev = db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, settingKey))
      .get();

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const res = await fetchImpl(target.url, {
        signal: controller.signal,
        headers: { "User-Agent": "TrendShot-KB-Checker/1.0" },
      });
      clearTimeout(timeout);

      if (!res.ok) {
        details.push({
          id: target.id,
          platform: target.platform,
          status: "unreachable",
          httpStatus: res.status,
          error: `HTTP ${res.status}`,
        });
        continue;
      }

      reachable += 1;
      const rawText = await res.text();
      // Normalize whitespace & strip scripts/tags minimally to reduce noisy dynamic diffs
      const cleaned = rawText
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 20000);

      const newHash = crypto.createHash("sha256").update(cleaned).digest("hex").slice(0, 16);

      if (!prev) {
        db.insert(appSettings)
          .values({ key: settingKey, value: newHash, updatedAt: now })
          .onConflictDoUpdate({
            target: appSettings.key,
            set: { value: newHash, updatedAt: now },
          })
          .run();
        details.push({
          id: target.id,
          platform: target.platform,
          status: "baseline_saved",
          httpStatus: res.status,
        });
      } else if (prev.value !== newHash) {
        changesDetected += 1;
        db.insert(appSettings)
          .values({ key: settingKey, value: newHash, updatedAt: now })
          .onConflictDoUpdate({
            target: appSettings.key,
            set: { value: newHash, updatedAt: now },
          })
          .run();

        // Create a PENDING entry flagging human review — never auto-approve and never invent claims
        db.insert(knowledgeEntries)
          .values({
            id: `kb-pending-check-${crypto.randomUUID()}`,
            platform: target.platform,
            statement: `رُصد تغيير في محتوى صفحة التوثيق الرسمية (${target.label}) بتاريخ ${new Date(now).toISOString().slice(0, 10)}. يرجى مراجعة الصفحة يدوياً وتحديث القاعدة إن لزم الأمر قبل الموافقة.`,
            source: target.label,
            sourceUrl: target.url,
            sourceType: "official",
            dateVerified: new Date(now).toISOString().slice(0, 10),
            confidence: "low",
            status: "pending",
            reviewedBy: null,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        pendingCreated += 1;
        details.push({
          id: target.id,
          platform: target.platform,
          status: "changed",
          httpStatus: res.status,
        });
      } else {
        details.push({
          id: target.id,
          platform: target.platform,
          status: "unchanged",
          httpStatus: res.status,
        });
      }
    } catch (err) {
      details.push({
        id: target.id,
        platform: target.platform,
        status: "unreachable",
        error: err instanceof Error ? err.message : "Network error",
      });
    }
  }

  return {
    checkedAt: new Date(now).toISOString(),
    targetsChecked: OFFICIAL_TARGETS.length,
    reachable,
    changesDetected,
    pendingCreated,
    details,
  };
}
