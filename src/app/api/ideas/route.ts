import { NextRequest, NextResponse } from "next/server";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const url = new URL(req.url);
    const profileId = url.searchParams.get("profileId") || undefined;
    const status = url.searchParams.get("status") || undefined;
    const ideas = repo.listIdeas({ profileId, status });
    return NextResponse.json({ ideas });
  } catch (err) {
    return handleApiError(err);
  }
}
