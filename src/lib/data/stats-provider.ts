/** Server-only: reads the promoted provider from data/internal. */
import { readFileSync } from "node:fs";
import path from "node:path";
import { loadBuildFeed } from "./build-feed";
import { describeStatsProvider, type StatsProvider } from "./stats-provider-shared";

export * from "./stats-provider-shared";

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "data", "internal", file), "utf-8")) as T;
  } catch {
    return null;
  }
}

let cached: StatsProvider | undefined;

export function getStatsProvider(): StatsProvider {
  if (cached) return cached;
  cached = describeStatsProvider(readJson("augment-stats-feed.json"), loadBuildFeed());
  return cached;
}
