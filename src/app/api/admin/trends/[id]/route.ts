import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const PatchTrendSchema = z.object({
  isBlocked: z.boolean().optional(),
  requiresHumanReview: z.boolean().optional(),
  stage: z.enum(["emerging", "rising", "peak", "fading", "expired"]).optional(),
  memeDetails: z
    .object({
      whereUsed: z.string().max(300),
      tone: z.string().max(300),
      jokeStructure: z.string().max(400),
      suitableUse: z.string().max(400),
      badUse: z.string().max(400),
      verificationStatus: z.enum(["verified", "unverified"]),
    })
    .optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const { id } = await context.params;
    const body = PatchTrendSchema.parse(await req.json());
    repo.adminSetTrendModeration(id, {
      isBlocked: body.isBlocked,
      requiresHumanReview: body.requiresHumanReview,
      stage: body.stage,
      memeDetailsJson: body.memeDetails ? JSON.stringify(body.memeDetails) : undefined,
    });
    return NextResponse.json({ ok: true });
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
    const repo = ScopedRepository.forAdmin(auth);
    const { id } = await context.params;
    repo.adminDeleteTrend(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
