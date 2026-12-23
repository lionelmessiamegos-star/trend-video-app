import type { profiles } from "@/db/schema";

/**
 * Snapshot of the active profile carried inside the HMAC-signed session
 * token. On ephemeral serverless SQLite (Vercel /tmp) each container has
 * its own DB file: the user row was already hydrated from the token, but
 * the profile was not, so generation on a fresh container failed with
 * "الملف الشخصي غير موجود". Carrying the profile lets a fresh container
 * restore it exactly (same id) instead of erroring.
 */
export interface ProfileSnapshot {
  id: string;
  name: string;
  creatorType: string;
  niche: string;
  subNiche: string | null;
  targetAudience: string;
  country: string;
  dialect: "egyptian_arabic" | "msa" | "english";
  goal: "reach" | "followers" | "sales" | "authority" | "fun";
  platformsJson: string;
  cameraMode: "on_camera" | "faceless" | "both";
  availablePeoplePlaces: string | null;
  equipment: string | null;
  timePerVideo: string | null;
  budget: string | null;
  tone: string | null;
  forbiddenTopicsJson: string;
  allowPoliticsReligion: number;
  referenceLinksJson: string;
  onboardingCompleted: number;
  isActive: number;
  createdAt: number;
  updatedAt: number;
}

export function toProfileSnapshot(
  row: typeof profiles.$inferSelect
): ProfileSnapshot {
  const { userId: _userId, ...rest } = row;
  return rest;
}

const DIALECTS = ["egyptian_arabic", "msa", "english"] as const;
const GOALS = ["reach", "followers", "sales", "authority", "fun"] as const;
const CAMERA_MODES = ["on_camera", "faceless", "both"] as const;

function cleanStr(value: unknown, max: number, fallback = ""): string {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : fallback;
}
function cleanJsonArray(value: unknown, fallback: string): string {
  if (typeof value !== "string" || value.length > 2000) return fallback;
  try {
    return Array.isArray(JSON.parse(value)) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Validate/sanitize a snapshot from a token or from the client cache. */
export function sanitizeProfileSnapshot(
  raw: unknown
): ProfileSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const id = cleanStr(p.id, 80);
  const name = cleanStr(p.name, 80);
  const niche = cleanStr(p.niche, 100);
  const targetAudience = cleanStr(p.targetAudience, 200);
  if (!id || !name || !niche || targetAudience.length < 2) return null;
  const now = Date.now();
  return {
    id,
    name,
    creatorType: cleanStr(p.creatorType, 80, "صانع محتوى فردي"),
    niche,
    subNiche: cleanStr(p.subNiche, 120),
    targetAudience,
    country: cleanStr(p.country, 10, "EG"),
    dialect: DIALECTS.includes(p.dialect as never)
      ? (p.dialect as ProfileSnapshot["dialect"])
      : "egyptian_arabic",
    goal: GOALS.includes(p.goal as never)
      ? (p.goal as ProfileSnapshot["goal"])
      : "reach",
    platformsJson: cleanJsonArray(
      p.platformsJson,
      '["tiktok","instagram_reels","youtube_shorts"]'
    ),
    cameraMode: CAMERA_MODES.includes(p.cameraMode as never)
      ? (p.cameraMode as ProfileSnapshot["cameraMode"])
      : "on_camera",
    availablePeoplePlaces: cleanStr(p.availablePeoplePlaces, 200, "البيت / المكتب"),
    equipment: cleanStr(p.equipment, 200, "موبايل وإضاءة طبيعية"),
    timePerVideo: cleanStr(p.timePerVideo, 80, "30-60 دقيقة"),
    budget: cleanStr(p.budget, 80, "مجاني / بدون ميزانية"),
    tone: cleanStr(p.tone, 120, "طبيعي وعملي وقريب من الناس"),
    forbiddenTopicsJson: cleanJsonArray(p.forbiddenTopicsJson, "[]"),
    allowPoliticsReligion: p.allowPoliticsReligion ? 1 : 0,
    referenceLinksJson: cleanJsonArray(p.referenceLinksJson, "[]"),
    onboardingCompleted: p.onboardingCompleted ? 1 : 0,
    isActive: 1,
    createdAt:
      typeof p.createdAt === "number" && p.createdAt > 0 ? p.createdAt : now,
    updatedAt:
      typeof p.updatedAt === "number" && p.updatedAt > 0 ? p.updatedAt : now,
  };
}

