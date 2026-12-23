import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

const FeedbackSchema = z.object({
  ideaId: z.string().min(1),
  action: z.enum(["like", "reject", "save", "filmed"]),
  rejectReason: z.string().max(300).optional(),
  notes: z.string().max(500).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const profileId = new URL(req.url).searchParams.get("profileId") || undefined;
    return NextResponse.json({ feedback: repo.listFeedback(profileId) });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = await req.json();
    const data = FeedbackSchema.parse(body);
    if (data.action === "reject" && !data.rejectReason?.trim()) {
      return NextResponse.json(
        { error: "من فضلك اذكر سبب الرفض عشان نحسن الأفكار الجاية" },
        { status: 400 }
      );
    }
    const created = repo.recordFeedback(data);
    return NextResponse.json({ feedback: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
