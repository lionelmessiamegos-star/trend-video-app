import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth, refreshSessionProfile } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

const CreateProfileSchema = z.object({
  name: z.string().min(1, "اسم الحساب مطلوب").max(80),
  creatorType: z.string().max(80).optional(),
  niche: z.string().min(1, "التخصص مطلوب").max(100),
  subNiche: z.string().max(120).optional(),
  targetAudience: z.string().min(2, "الجمهور المستهدف مطلوب").max(200),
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
  setActive: z.boolean().optional(),
});

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    return NextResponse.json({ profiles: repo.listProfiles() });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = await req.json();
    const data = CreateProfileSchema.parse(body);
    const profile = repo.createProfile(data);
    if (profile.isActive === 1 && auth) {
      await refreshSessionProfile(auth, profile);
    }
    return NextResponse.json({ profile }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
