import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { abilityNumber, abilityView, rankCount, stripIconSlots } from "@/lib/champions/ability-view";
import { abilityChangesByKey, abilityKeyFor, balanceRows, formatDelta, type ModeBalanceFile } from "@/lib/champions/mode-balance";
import type { AbilityEntry } from "@/lib/types";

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

  test("ability numbers use the reader's decimal mark", () => {
    expect(abilityNumber(0.75, "de")).toBe("0,75");
    expect(abilityNumber(5.5, "fr")).toBe("5,5");
    expect(abilityNumber(0.25, "en")).toBe("0.25");
    expect(abilityNumber(1100, "de")).toBe("1100");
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

describe("champion page below the Overview", () => {
  const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/champions/[slug]/champion-detail.tsx"), "utf8");
  test("uses the Broadcast sections, not the legacy cards", () => {
    expect(page).toContain("<ChampionAbilities");
    expect(page).not.toContain("glass-card");
    expect(page).not.toContain("BaseStatsTable");
  });

  // Owner decision 2026-10-28: the heuristic sections below the provider's own
  // numbers read as noise next to the Plan tab; every champion page drops them.
  test("drops the kit-heuristic sections the Plan tab replaced", () => {
    for (const legacy of [
      "<ChampionScaling", // level 1-18 stat explorer
      "<ChampionKin", // same kit, same augments
      "<ChampionMatrixClient", // round matrix
      "champion-mechanics", // mechanical analysis
      "champion-ranked", // best augments ranked for this champion
      "<AugmentRow",
      "<InteractionRow",
    ]) {
      expect(page, legacy).not.toContain(legacy);
    }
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
    const rows = balanceRows({ aram: { dmg_taken: 1.1 }, mayhem: { dmg_taken: 0.95, healing: 1 }, overridden: ["dmg_taken"], abilities: [], masked: [] });
    expect(rows).toEqual([{ key: "dmg_taken", delta: -5, aramDelta: 10, tone: "buff", unit: "%" }]);
    expect(formatDelta(-5, "%", "en")).toBe("−5%");
    expect(formatDelta(2.5, "%", "en")).toBe("+2.5%");
    expect(formatDelta(2.5, "%", "de")).toBe("+2,5%");
    expect(formatDelta(-15, "", "en")).toBe("−15");
  });

  test("Riot 26.23 set Yasuo's Mayhem attack speed bonus to 0%", () => {
    // Riot 26.23 notes, ARAM: Mayhem: "Yasuo Total Attack Speed Increase: 2.5% ⇒ 0%".
    expect(file.champions.yasuo.mayhem.total_as).toBe(1);
    expect(balanceRows(file.champions.yasuo).map((r) => [r.key, r.delta, r.aramDelta])).toEqual([["total_as", 0, 2.5]]);
  });

  test("a masked value is never shown as a number", () => {
    const rows = balanceRows({
      aram: { dmg_dealt: 1.05 },
      mayhem: { dmg_dealt: 1.05, dmg_taken: 0.95 },
      overridden: ["dmg_taken"],
      abilities: [],
      masked: ["dmg_dealt"],
    });
    expect(rows.map((r) => r.key)).toEqual(["dmg_taken"]);
    for (const [slug, entry] of Object.entries(file.champions)) {
      for (const key of entry.masked) {
        expect(balanceRows(entry).map((r) => r.key), `${slug}.${key}`).not.toContain(key);
      }
    }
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
      expect(Object.keys(entry).sort()).toEqual(["abilities", "aram", "masked", "mayhem", "overridden"]);
    }
  });

  test("the page shows the strip and feeds the ability notes", () => {
    const page = readFileSync(path.join(process.cwd(), "src/app/[locale]/champions/[slug]/champion-detail.tsx"), "utf8");
    expect(page).toContain("<ChampionModeBalance");
    expect(page).toContain("mayhemChanges={abilityChangesByKey(modeBalance, abilityProfile.abilities)}");
  });
});
