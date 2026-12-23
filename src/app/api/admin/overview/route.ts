import { NextResponse } from "next/server";
import { ScopedRepository } from "@/db/scoped";
import { getSessionAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getSpendingStatus } from "@/ai/cost";
import { detectConfiguredProvider } from "@/ai/providers/live";

export async function GET() {
  try {
    const auth = await getSessionAuth();
    const repo = ScopedRepository.forAdmin(auth);
    const stats = repo.adminGetOverviewStats();
    const spending = getSpendingStatus();
    const settings = repo.adminGetSettingsMap();
    const provider = detectConfiguredProvider();

    return NextResponse.json({
      stats,
      spending,
      settings,
      aiProvider: provider,
      youtubeApiConfigured: Boolean(process.env.YOUTUBE_API_KEY),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
