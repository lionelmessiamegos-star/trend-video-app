import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

export async function DELETE() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    repo.deleteAllUserData();
    await clearSessionCookie();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
