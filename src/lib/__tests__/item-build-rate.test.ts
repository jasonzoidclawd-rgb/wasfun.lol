import { describe, expect, it } from "vitest";
import { buildRateShares, gradeByBuildRate, itemKey } from "@/lib/items/build-rate";

const row = (items: string[], pickRate: number) => ({ items: items.map((sourceSlug) => ({ sourceSlug })), pickRate });

describe("item build-rate grades", () => {
  it("matches catalog names to feed slugs", () => {
    expect(itemKey("Giant's Belt")).toBe(itemKey("giants_belt"));
  });

  it("weights each champion by play rate and never counts one game twice", () => {
    const shares = buildRateShares({
      champions: {
        a: { pickRate: 30, items: { starting: [row(["tiamat"], 50)], core: [row(["tiamat", "hubris"], 40), row(["hubris"], 60)] } },
        b: { pickRate: 10, items: { core: [row(["hubris"], 20)] } },
        c: { pickRate: null, items: { core: [row(["tiamat"], 100)] } },
      },
    });
    // a: tiamat max(50, 40) = 50% of a's games; hubris 100%. b: hubris 20%. c is unplayed.
    expect(shares.get("tiamat")).toBeCloseTo((30 * 0.5) / 40);
    expect(shares.get("hubris")).toBeCloseTo((30 * 1 + 10 * 0.2) / 40);
  });

  it("grades by rank within a class, so components never outrank legendaries' letters", () => {
    const shares = new Map<string, number>([
      ...Array.from({ length: 20 }, (_, i) => [`leg${i}`, (20 - i) / 100] as [string, number]),
      ["longsword", 0.9],
      ["rubycrystal", 0.01],
    ]);
    const grades = gradeByBuildRate(shares, (k) => (k.startsWith("leg") ? "legendary" : "component"));
    expect(grades.get("leg0")).toBe("S+");
    expect(grades.get("leg2")).toBe("S");
    expect(grades.get("leg19")).toBe("C");
    expect(grades.get("longsword")).toBe("S+");
    expect(grades.get("rubycrystal")).toBe("B");
    expect(grades.has("unused")).toBe(false);
  });
});
