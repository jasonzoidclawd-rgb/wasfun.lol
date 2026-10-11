import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { abilityView, rankCount, stripIconSlots } from "@/lib/champions/ability-view";
import { kitKin } from "@/lib/champions/kit-kin";
import { abilityChangesByKey, abilityKeyFor, balanceRows, formatDelta, type ModeBalanceFile } from "@/lib/champions/mode-balance";
import { buildScalingTable, growthAt, rankAt, valueAt } from "@/lib/champions/scaling";
import type { AbilityEntry, ChampionBaseStats } from "@/lib/types";

const stats = (over: Partial<ChampionBaseStats> = {}): ChampionBaseStats => ({
  baseHP: 600, hpGrowth: 100, baseArmor: 30, armorGrowth: 4, baseMR: 30, mrGrowth: 1.3, baseAD: 60, adGrowth: 3,
  baseAS: 0.65, asGrowth: 2.5, attackRange: 550, moveSpeed: 330, baseMP: 300, mpGrowth: 25, baseHPRegen: 5, hpRegenGrowth: 0.5,
  ...over,
});

describe("level explorer", () => {
  test("follows Riot's per-level growth curve", () => {
    expect(growthAt(100, 1)).toBe(0);
    // Teemo: 615 health + 104 per level is 2383 at 18, as the old @18 column showed
    expect(Math.round(valueAt([615, 104], 18))).toBe(2383);
    // attack speed grows as a percentage of base
    expect(valueAt([0.69, 3.38], 18, true)).toBeCloseTo(0.69 * (1 + growthAt(3.38, 18) / 100), 6);
  });

  test("ranks 1 = highest with ties sharing the better rank", () => {
    const self = stats({ baseHP: 600 });
    const table = buildScalingTable(self, [self, stats({ baseHP: 700 }), stats({ baseHP: 600 }), stats({ baseHP: 500 })]);
    const health = table.find((r) => r.key === "health")!;
    expect(rankAt(health, 1)).toMatchObject({ value: 600, rank: 2, count: 4 });
  });

  test("compares mana only between real mana pools", () => {
    const energy = stats({ baseMP: 200, mpGrowth: 0 });
    const table = buildScalingTable(stats(), [stats(), energy]);
    expect(table.find((r) => r.key === "mana")!.field).toHaveLength(1);
    expect(buildScalingTable(energy, [energy]).some((r) => r.key === "mana")).toBe(false);
  });
});

describe("ability rows", () => {
  const ability = (key: AbilityEntry["key"], s: AbilityEntry["stats"]): AbilityEntry => ({ key, name: "x", icon: "", description: "", stats: s });

  test("ultimates show only the ranks the game reaches", () => {
    expect(rankCount("teemo", "R")).toBe(3);
    expect(rankCount("nidalee", "R")).toBe(4);
    expect(rankCount("teemo", "Q")).toBe(5);
    expect(rankCount("teemo", "passive")).toBeNull();
    const view = abilityView("teemo", ability("R", { baseDamage: [200, 325, 450, 575, 700], manaCost: [75, 55, 35, 35, 35], cooldown: [0.25, 0.25, 0.25, 0.25, 0.25] }));
    expect(view.ladders).toEqual([
      { key: "damage", values: [200, 325, 450], seconds: false },
      { key: "cost", values: [75, 55, 35], seconds: false },
      { key: "cooldown", values: [0.25], seconds: true },
    ]);
    expect(view.ranks).toBe(3);
  });

  test("drops self-cast token ranges and keeps ratios as percentages", () => {
    const view = abilityView("teemo", ability("W", { range: 20, apRatio: 0.7, totalAdRatio: 1 }));
    expect(view.range).toBeNull();
    expect(view.ratios).toEqual([{ key: "ap", percent: 70 }, { key: "totalAd", percent: 100 }]);
  });

  test("strips Riot's inline icon slots from ability text", () => {
    expect(stripIconSlots("will poison the target %i:OnHit% On-Hit, dealing")).toBe("will poison the target On-Hit, dealing");
  });
});

describe("same-kit champions", () => {
  test("orders by kit overlap, then shared role, then rank", () => {
    const self = { slug: "a", kit_tags: ["ability", "dot", "haste"], tags: ["mage"] };
    const kin = kitKin(self, [
      self,
      { slug: "b", kit_tags: ["ability", "dot", "haste"], tags: ["tank"], rank: 50 },
      { slug: "c", kit_tags: ["ability", "dot", "haste"], tags: ["mage"], rank: 90 },
      { slug: "d", kit_tags: ["ability", "dot"], tags: ["mage"], rank: 1 },
      { slug: "e", kit_tags: ["tank"], tags: ["mage"], rank: 2 },
    ]);
    expect(kin.map((k) => k.champion.slug)).toEqual(["c", "b", "d"]);
    expect(kin[2]).toMatchObject({ shared: ["ability", "dot"], extra: [] });
  });
});

describe("champion page below the Overview", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/champions/[slug]/page.tsx"), "utf8");
  test("uses the Broadcast sections, not the legacy cards", () => {
    expect(page).toContain("<ChampionAbilities");
    expect(page).toContain("<ChampionScaling");
    expect(page).toContain("<ChampionKin");
    expect(page).not.toContain("glass-card");
    expect(page).not.toContain("BaseStatsTable");
  });
});

describe("Mayhem balance", () => {
  const file = JSON.parse(
    readFileSync(path.join(process.cwd(), "public/data/champion-mode-balance.json"), "utf8"),
  ) as ModeBalanceFile;
  const kit = [
    { key: "passive", name: "Flurry" },
    { key: "Q", name: "Sonic Wave / Resonating Strike" },
    { key: "R", name: "Skaarl, the Cowardly Lizard" },
  ];

  test("Mayhem's override replaces the ARAM value it names", () => {
    const rows = balanceRows(file.champions.teemo);
    expect(rows.map((r) => [r.key, r.delta, r.aramDelta, r.tone])).toEqual([
      ["dmg_dealt", -5, null, "nerf"],
      ["dmg_taken", 10, null, "nerf"],
      ["ability_haste", 0, -15, "neutral"],
    ]);
  });

  test("less damage taken is a buff; neutral keys without an override are hidden", () => {
    const rows = balanceRows({ aram: { dmg_taken: 1.1 }, mayhem: { dmg_taken: 0.95, healing: 1 }, overridden: ["dmg_taken"], abilities: [] });
    expect(rows).toEqual([{ key: "dmg_taken", delta: -5, aramDelta: 10, tone: "buff", unit: "%" }]);
    expect(formatDelta(-5, "%")).toBe("−5%");
    expect(formatDelta(2.5, "%")).toBe("+2.5%");
    expect(formatDelta(-15, "")).toBe("−15");
  });

  test("ability changes attach to the ability they name", () => {
    expect(abilityKeyFor("I", kit)).toBe("passive");
    expect(abilityKeyFor("W", kit)).toBe("W");
    expect(abilityKeyFor("Resonating Strike", kit)).toBe("Q");
    expect(abilityKeyFor("Skaarl the Cowardly Lizard", kit)).toBe("R");
    expect(abilityKeyFor("General", kit)).toBeNull();
    expect(abilityKeyFor("Soulflare", kit)).toBeNull();
    const byKey = abilityChangesByKey(file.champions.garen, [{ key: "passive", name: "Perseverance" }, { key: "W", name: "Courage" }]);
    expect(Object.keys(byKey)).toEqual(["passive", "W"]);
  });

  test("the published file covers the roster with game balance only", () => {
    const slugs = Object.keys(file.champions);
    expect(slugs.length).toBeGreaterThan(100);
    expect(file.source.license).toContain("CC BY-SA");
    for (const entry of Object.values(file.champions)) {
      expect(Object.keys(entry).sort()).toEqual(["abilities", "aram", "mayhem", "overridden"]);
    }
  });

  test("the page shows the strip and feeds the ability notes", () => {
    const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/champions/[slug]/page.tsx"), "utf8");
    expect(page).toContain("<ChampionModeBalance");
    expect(page).toContain("mayhemChanges={abilityChangesByKey(modeBalance, abilityProfile.abilities)}");
  });
});
