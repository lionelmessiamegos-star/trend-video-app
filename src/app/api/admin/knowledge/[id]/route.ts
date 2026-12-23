import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const ReviewSchema = z.object({
  status: z.enum(["approved", "rejected"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const { id } = await context.params;
    const body = ReviewSchema.parse(await req.json());
    repo.adminReviewKnowledgeEntry(id, body.status);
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
    repo.adminDeleteKnowledgeEntry(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
