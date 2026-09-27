import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Day the provider measured the statistics (the champion build feed's
 * dataDate, YYYY-MM-DD), not when we scraped them. Kept out of clocks.ts:
 * patch-notes routes read the clocks and must not trace data/internal.
 */
export function readStatsMeasuredOn(): string | null {
  try {
    const feed = JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8")) as { dataDate?: unknown };
    return typeof feed.dataDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(feed.dataDate) ? feed.dataDate : null;
  } catch {
    return null;
  }
}

/** The server's clock when a page is rendered (at build time for prerendered pages). */
export function serverRenderTime(): number {
  return Date.now();
}
