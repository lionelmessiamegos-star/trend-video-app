import { ensureFreshTrendsCache } from "@/trends/collector";

let schedulerStarted = false;

export function triggerBackgroundCollectionIfStale(): void {
  ensureFreshTrendsCache().catch((err) => {
    console.error("[scheduler] background trend collection failed:", err);
  });
}

export function startInProcessScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;
  // Run initial check shortly after boot, then check every 15 minutes if interval elapsed
  setTimeout(() => triggerBackgroundCollectionIfStale(), 2000).unref();
  setInterval(() => triggerBackgroundCollectionIfStale(), 15 * 60_000).unref();
}
