import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const ToggleSourceSchema = z.object({
  sourceId: z.string().min(2).max(80),
  enabled: z.boolean(),
});

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const sources = repo.adminListSources();
    const runs = repo.adminGetSourceRuns();
    return NextResponse.json({ sources, runs });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const body = ToggleSourceSchema.parse(await req.json());
    repo.adminToggleSource(body.sourceId, body.enabled);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
