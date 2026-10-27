import { describe, expect, it, vi } from "vitest";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { readStatsMeasuredOn } from "@/lib/data/stats-measured";
import { loadChampionStatsDetail } from "@/lib/champions/champion-stats-detail";

describe("loadBuildFeed", () => {
  it("parses the feed once per production process and shares it with every reader", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const first = loadBuildFeed<{ dataDate?: string; champions?: Record<string, unknown> }>();
      expect(first?.champions && Object.keys(first.champions).length).toBeGreaterThan(0);
      expect(loadBuildFeed()).toBe(first);
      expect(readStatsMeasuredOn()).toBe(first?.dataDate);
      expect(loadChampionStatsDetail("yasuo").performance).not.toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  }, 60000);

  it("re-reads outside production so a refreshed feed shows at once", () => {
    expect(loadBuildFeed()).not.toBe(loadBuildFeed());
  }, 60000);
});
