import { NextResponse } from "next/server";
import { getSessionAuth } from "@/lib/auth";
import { ScopedRepository } from "@/db/scoped";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forUser(auth);
    const exported = repo.exportAllUserData();
    return new NextResponse(JSON.stringify(exported, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="trendshot-my-data.json"',
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
