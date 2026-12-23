import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
};

export async function GET() {
  const auth = await getSessionAuth();
  if (!auth) {
    return NextResponse.json(
      { user: null, profiles: [] },
      { headers: NO_STORE_HEADERS }
    );
  }
  try {
    const repo = ScopedRepository.forUser(auth);
    const user = repo.getCurrentUser();
    const profiles = repo.listProfiles();
    return NextResponse.json(
      { user, profiles },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const PatchPrefsSchema = z.object({
  displayName: z.string().min(2).max(60).optional(),
  theme: z.enum(["light", "dark", "system"]).optional(),
  uiLanguage: z.enum(["ar", "en"]).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const body = await req.json();
    const data = PatchPrefsSchema.parse(body);
    const user = repo.updateUserPreferences(data);
    return NextResponse.json({ user }, { headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err);
  }
}
