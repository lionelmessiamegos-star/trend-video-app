import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth, refreshSessionProfile } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

const PatchProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  creatorType: z.string().max(80).optional(),
  niche: z.string().min(1).max(100).optional(),
  subNiche: z.string().max(120).optional(),
  targetAudience: z.string().min(2).max(200).optional(),
  country: z.string().max(10).optional(),
  dialect: z.enum(["egyptian_arabic", "msa", "english"]).optional(),
  goal: z.enum(["reach", "followers", "sales", "authority", "fun"]).optional(),
  platforms: z
    .array(z.enum(["tiktok", "instagram_reels", "youtube_shorts", "facebook_reels"]))
    .min(1)
    .optional(),
  cameraMode: z.enum(["on_camera", "faceless", "both"]).optional(),
  availablePeoplePlaces: z.string().max(200).optional(),
  equipment: z.string().max(200).optional(),
  timePerVideo: z.string().max(80).optional(),
  budget: z.string().max(80).optional(),
  tone: z.string().max(120).optional(),
  forbiddenTopics: z.array(z.string().max(80)).optional(),
  allowPoliticsReligion: z.boolean().optional(),
  referenceLinks: z.array(z.string().max(300)).optional(),
  onboardingCompleted: z.boolean().optional(),
  isActive: z.boolean().optional(),
  profileSnapshot: z.unknown().optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const { id } = await context.params;
    return NextResponse.json({ profile: repo.getProfile(id) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const { id } = await context.params;
    const body = await req.json();
    const { profileSnapshot, ...data } = PatchProfileSchema.parse(body);
    const profile = repo.updateProfile(id, data, profileSnapshot);
    if (profile.isActive === 1 && auth) {
      await refreshSessionProfile(auth, profile);
    }
    return NextResponse.json({ profile });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const { id } = await context.params;
    repo.deleteProfile(id);
    if (auth) {
      // Drop the deleted profile from the signed cookie so a fresh
      // container does not resurrect it.
      await refreshSessionProfile(auth, repo.getActiveProfile());
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
