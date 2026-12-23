import { NextResponse } from "next/server";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const logs = repo.adminListAuditLogs(150);
    return NextResponse.json({ logs });
  } catch (err) {
    return handleApiError(err);
  }
}
