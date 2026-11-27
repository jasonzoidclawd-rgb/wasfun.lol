import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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

  it("rounds tick positions to two decimals before they reach Flight", async () => {
    const tree = await ChampionPerformance({
      championName: "Nocturne", source: "ARAMKit", locale: "en",
      performance: {
        provider: "aramkit", games: null, rank: null, count: 3, sides: null, high: null,
        stats: [{ key: "kda", unit: "ratio", value: 2, average: 2, rank: 2, count: 3, values: [1, 2, 4] }],
      },
    });
    const ticks = elements(tree).filter((node) => node.type === PerformanceTicks);
    expect(ticks.map((node) => node.props)).toEqual([{ positions: [0, 33.33, 100] }]);
  });

  // A champion page draws 18 of these with ~173 ticks each; one <path> per tick
  // made 238 KB of the 708 KB Ahri page (measured on the 2026-11-24 build).
  it("draws every tick in one path so a 173-tick row stays small", () => {
    const positions = Array.from({ length: 173 }, (_, i) => Math.round((i / 172) * 10000) / 100);
    const html = renderToStaticMarkup(createElement(PerformanceTicks, { positions }));
    expect(html.match(/<path/g)).toHaveLength(1);
    expect(html.match(/vector-effect/g)).toHaveLength(1);
    expect(html.match(/M[\d.]+ 9v10/g)).toHaveLength(173);
    expect(html).toContain("M33.72 9v10");
    expect(html.length).toBeLessThan(2500);
  });
});
