import { NextRequest, NextResponse } from "next/server";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const { id } = await context.params;
    const idea = repo.getIdea(id);
    return NextResponse.json({ idea });
  } catch (err) {
    return handleApiError(err);
  }
}
