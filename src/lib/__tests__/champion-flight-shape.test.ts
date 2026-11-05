import { readFileSync } from "node:fs";
import { isValidElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PerformanceTicks } from "@/components/champions/PerformanceTicks";
import { ChampionPerformance } from "@/components/champions/ChampionPerformance";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));

function elements(node: ReactNode): { type: unknown; props: Record<string, unknown> }[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<Record<string, unknown>>(node)) return [];
  return [node, ...elements(node.props.children as ReactNode)];
}

describe("champion performance Flight shape", () => {
  it("sends tick positions instead of an expanded SVG element tree", async () => {
    expect(readFileSync("src/components/champions/PerformanceTicks.tsx", "utf8")).toMatch(/^"use client";/);
    const tree = await ChampionPerformance({
      championName: "Nocturne", source: "ARAMKit", locale: "en",
      performance: {
        provider: "aramkit", games: null, rank: null, count: 3, sides: null, high: null,
        stats: [{ key: "kda", unit: "ratio", value: 2, average: 2, rank: 2, count: 3, values: [1, 2, 3] }],
      },
    });
    const nodes = elements(tree);
    expect(nodes.filter((node) => node.type === "line")).toEqual([]);
    const ticks = nodes.filter((node) => node.type === PerformanceTicks);
    expect(ticks.map((node) => node.props)).toEqual([{ positions: [0, 50, 100] }]);
  });
});
