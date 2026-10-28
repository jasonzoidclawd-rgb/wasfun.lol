import { readFileSync } from "node:fs";
import path from "node:path";

let cached: unknown = null;

/**
 * The provider's champion build feed (data/internal/champion-build-feed.json,
 * about 46 MB), parsed once per production process and shared by every reader.
 *
 * Plan, pick and champion pages each used to re-read and re-parse it per render
 * (0.6-1 s a call), which was about 25 of the 31 minutes of page generation in
 * the production build and, with the snapshots added in #197, pushed it past
 * Vercel's 45-minute limit. The file cannot change inside one build or one
 * server process. Dev and tests re-read so a refreshed feed shows at once.
 *
 * Callers must treat the result as read-only. A failed read is never cached.
 * Keep the literal path here: Vercel's file tracer bundles only what it can
 * resolve, so every route that imports this reader gets the file.
 */
export function loadBuildFeed<T>(): T | null {
  const production = process.env.NODE_ENV === "production";
  if (production && cached) return cached as T;
  let feed: unknown;
  try {
    feed = JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"));
  } catch {
    return null;
  }
  if (production) cached = feed;
  return feed as T;
}
