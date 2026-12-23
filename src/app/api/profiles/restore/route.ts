import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionAuth, refreshSessionProfile } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

const RestoreSchema = z.object({
  profiles: z.array(z.unknown()).max(10),
});

/**
 * Self-heal for ephemeral (Vercel /tmp) containers: the client still has
 * the user's profiles cached, but this container's DB never saw them.
 * Restores them (same ids) and puts the active one into the signed cookie.
 * On a persistent DB restoreProfileSnapshot is a no-op, so a profile the
 * user deleted is never resurrected there.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const { profiles: snapshots } = RestoreSchema.parse(await req.json());

    for (const snapshot of snapshots) {
      repo.restoreProfileSnapshot(snapshot);
    }

    const profiles = repo.listProfiles();
    const active = repo.getActiveProfile();
    if (auth && active) {
      await refreshSessionProfile(auth, active);
    }
    return NextResponse.json({ profiles });
  } catch (err) {
    return handleApiError(err);
  }
}
