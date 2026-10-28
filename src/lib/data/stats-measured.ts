import { loadBuildFeed } from "@/lib/data/build-feed";

/**
 * Day the provider measured the statistics (the champion build feed's
 * dataDate, YYYY-MM-DD), not when we scraped them. Kept out of clocks.ts:
 * patch-notes routes read the clocks and must not trace data/internal.
 */
export function readStatsMeasuredOn(): string | null {
  const feed = loadBuildFeed<{ dataDate?: unknown }>();
  return typeof feed?.dataDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(feed.dataDate) ? feed.dataDate : null;
}

/** The server's clock when a page is rendered (at build time for prerendered pages). */
export function serverRenderTime(): number {
  return Date.now();
}
