import { describe, expect, it } from "vitest";
import { computeItemBuilds, type BuildItem, type ItemBuildsFeed } from "@/lib/champions/item-builds";

const it3 = (...slugs: string[]) => slugs.map((sourceSlug) => ({ sourceSlug }));
const resolve = (i: { sourceSlug?: string } | string): BuildItem => {
  const key = typeof i === "string" ? i : (i.sourceSlug ?? "");
  return { key, name: key, icon: null, ident: null, grade: null };
};

const feed: ItemBuildsFeed = {
  champions: {
    nocturne: {
      items: {
        starting: [
          { items: it3("long_sword"), pickRate: 6, winRate: 48 },
          { items: it3("giants_belt"), pickRate: 9, winRate: 47 },
        ],
        boots: [{ items: it3("mercurys_treads"), pickRate: 40, winRate: 45 }],
        core: [
          { items: it3("hubris", "sundered_sky"), pickRate: 16, winRate: 47 },
          { items: it3("hubris", "deaths_dance"), pickRate: 3.7, winRate: 50 },
          { items: it3("hubris", "endless_hunger"), pickRate: 0.5, winRate: 60 },
        ],
        late: [],
      },
    },
  },
};

describe("computeItemBuilds", () => {
  it("ranks core paths by win rate above the build floor and marks the most built", () => {
    const groups = computeItemBuilds(feed, "nocturne", resolve);
    expect(groups.map((g) => g.key)).toEqual(["starting", "boots", "core"]);
    const core = groups.find((g) => g.key === "core")!;
    expect(core.paths.map((p) => p.items.map((i) => i.key).join(">"))).toEqual(["hubris>deaths_dance", "hubris>sundered_sky"]);
    expect(core.paths.map((p) => p.mostBuilt)).toEqual([false, true]);
  });

  it("orders the other groups by how often they are built", () => {
    const starting = computeItemBuilds(feed, "nocturne", resolve)[0];
    expect(starting.paths.map((p) => p.items[0].key)).toEqual(["giants_belt", "long_sword"]);
    expect(starting.paths.every((p) => !p.mostBuilt)).toBe(true);
  });

  it("is empty for a champion without builds", () => {
    expect(computeItemBuilds(feed, "teemo", resolve)).toEqual([]);
  });
});
