import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { itemTooltip, type TooltipPart } from "@/lib/game-tooltips/data";
import { itemClass, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import {
  gainsByStat,
  itemStatParts,
  panelChecked,
  PANEL_CHECKED,
  NOT_UPGRADED,
  nextWodChanges,
  readWodChanges,
  readWodConstants,
  statLines,
  statSetKey,
  UPGRADE_OF_STAT,
  upgradeRow,
  withGains,
  wodGainTable,
  wodItems,
  wodRowChange,
  type WodChanges,
  type WodConstants,
} from "@/lib/augments/weapon-of-destiny";

const WOD: WodConstants = {
  patch: "26.23",
  goldValue: 200,
  baselineGold: 1000,
  upgrades: { UpgradeAD: 30, UpgradeAP: 50, UpgradeAS: 0.4, UpgradeLifesteal: 0.25, UpgradeOmnivamp: 0.25, UpgradeHSPower: 0.2, UpgradeHealth: 375 },
};

// Riot's stat lines, trimmed from public/data/game-tooltips (26.23)
const HUNGER: TooltipPart[] = [
  "<attention>%i:scaleAD% ", { b: [65], n: "FlatPhysicalDamageMod" }, "</attention> Attack Damage<br><attention>%i:scaleSV% ",
  { b: [5], n: "PercentOmnivampMod" }, "%</attention> Omnivamp<br><attention>%i:scaleTenacity% ",
  { b: [20], n: "PercentTenacityItemMod" }, "%</attention> Tenacity",
];
const HUNGER_KO: TooltipPart[] = [
  "공격력 <attention>%i:scaleAD% ", { b: [65], n: "FlatPhysicalDamageMod" }, "</attention><br>모든 피해 흡혈 <attention>%i:scaleSV% ",
  { b: [5], n: "PercentOmnivampMod" }, "%</attention><br>강인함 <attention>%i:scaleTenacity% ", { b: [20], n: "PercentTenacityItemMod" }, "%</attention>",
];
const DAWNCORE: TooltipPart[] = [
  "<attention>%i:scaleAP% ", { b: [45], n: "FlatMagicDamageMod" }, "</attention> Ability Power<br><attention>%i:scaleHealShield% ",
  { b: [16], n: "PercentHealingAmountMod" }, "%</attention> Heal and Shield Power<br><attention>%i:scaleManaRegen% ",
  { b: [100], n: "PercentBaseMPRegenMod" }, "%</attention> Base Mana Regen",
];

const BOTRK: TooltipPart[] = [
  "<attention>%i:scaleAD% ", { b: [40], n: "FlatPhysicalDamageMod" }, "</attention> Attack Damage<br><attention>%i:scaleAS% ",
  { b: [25], n: "PercentAttackSpeedMod" }, "%</attention> Attack Speed<br><attention>%i:scaleLS% ", { b: [10], n: "PercentLifeStealMod" }, "%</attention> Life Steal",
];

describe("Weapon of Destiny upgrade per item", () => {
  it("splits 200 gold equally over the upgradeable stats and leaves tenacity out", () => {
    const row = upgradeRow(HUNGER, WOD);
    expect("gap" in row).toBe(false);
    if ("gap" in row) return;
    expect(row.shares).toBe(2);
    expect(gainsByStat(row)).toEqual({ FlatPhysicalDamageMod: 3, PercentOmnivampMod: 2.5 });
    expect(row.fixed.filter((p) => typeof p !== "string").map((p) => (p as { n: string }).n)).toEqual(["PercentTenacityItemMod"]);
  });

  // Creator videos' in-game Weapon of Destiny item panels (read frame by frame 2026-12-09; a third
  // party's game, not ours): fytzjy jI7uj-6Isec 0:31 Endless Hunger 173 AD / 95% omnivamp / 20%
  // tenacity, 1:14 Dawncore 150 AP / 58% HSP / 100% base mana regen; fytzjy 5Qd3jJl9jIc 0:48
  // Blade of the Ruined King 42 AD / 27.67% AS / 11.67% life steal, 1:12 Dawncore 290 AP / 114% HSP.
  // Under the equal split every stat of an item lands on the same whole number of upgrades, and
  // the stats outside the list stay at their base. (1:32 of the second video, Stormsurge 93 AP /
  // 17 magic pen / 7% MS, fits one upgrade only with the pre-26.22 UpgradeMagicPenFlat 25: old footage.)
  it("fits the creator panels at a whole number of upgrades", () => {
    const hunger = gainsByStat(upgradeRow(HUNGER, WOD));
    expect((173 - 65) / hunger.FlatPhysicalDamageMod).toBeCloseTo(36, 9);
    expect((95 - 5) / hunger.PercentOmnivampMod).toBeCloseTo(36, 9);
    const dawn = gainsByStat(upgradeRow(DAWNCORE, WOD));
    expect(dawn).toEqual({ FlatMagicDamageMod: 5, PercentHealingAmountMod: 2 });
    expect((150 - 45) / dawn.FlatMagicDamageMod).toBeCloseTo(21, 9);
    expect((58 - 16) / dawn.PercentHealingAmountMod).toBeCloseTo(21, 9);
    expect((290 - 45) / dawn.FlatMagicDamageMod).toBeCloseTo(49, 9);
    expect((114 - 16) / dawn.PercentHealingAmountMod).toBeCloseTo(49, 9);
    const botrk = gainsByStat(upgradeRow(BOTRK, WOD));
    expect(40 + botrk.FlatPhysicalDamageMod).toBeCloseTo(42, 9);
    expect(25 + botrk.PercentAttackSpeedMod).toBeCloseTo(27.67, 2);
    expect(10 + botrk.PercentLifeStealMod).toBeCloseTo(11.67, 2);
  });

  it("keeps Riot's word order in every language (label before the number in Korean)", () => {
    const row = upgradeRow(HUNGER_KO, WOD);
    if ("gap" in row) throw new Error("gap");
    expect(row.gains[0]).toBe("공격력 <attention>%i:scaleAD% ");
    expect(row.gains).toContain("<br>");
    expect(statLines(HUNGER_KO)).toHaveLength(3);
  });

  it("makes a row with a stat it does not know a gap, never a guess", () => {
    const odd: TooltipPart[] = [...HUNGER, "<br>", { b: [3], n: "Effect1Amount" }, " Something"];
    expect(upgradeRow(odd, WOD)).toEqual({ gap: ["Effect1Amount"] });
    // a known stat whose Upgrade value is missing from Riot's file is a gap too
    expect(upgradeRow(HUNGER, { ...WOD, upgrades: { UpgradeOmnivamp: 0.25 } })).toEqual({ gap: ["FlatPhysicalDamageMod"] });
    expect(upgradeRow(HUNGER, { patch: "26.23", gap: "missing GoldValue" })).toEqual({ gap: ["missing GoldValue"] });
  });

  it("maps every stat Riot gives an Upgrade value, and the generated file carries all of them", () => {
    const file = readWodConstants();
    expect(file?.gap).toBeUndefined();
    expect(Object.keys(file?.upgrades ?? {}).sort()).toEqual(Object.values(UPGRADE_OF_STAT).map((u) => u.key).sort());
  });

  it("leaves no eligible Mayhem item unexplained", () => {
    const data = JSON.parse(readFileSync("public/data/items.json", "utf-8")) as ItemsFile;
    const wod = readWodConstants()!;
    const items = wodItems(data, mayhemCatalog(data), (id) => statSetKey(itemStatParts(itemTooltip(id, "en"))), (i) => itemClass(i) === "legendary");
    expect(items.length).toBeGreaterThan(80);
    const gaps = items.flatMap((it) => {
      if (it.id == null || it.ambiguous) return [`${it.name}: ${it.id == null ? "no stat row" : "which row"}`];
      const row = upgradeRow(itemStatParts(itemTooltip(it.id, "en")), wod);
      return "gap" in row ? [`${it.name}: ${row.gap.join(", ")}`] : [];
    });
    expect(gaps).toEqual([]);
    const names = new Set(items.map((it) => it.name));
    // the wiki's three non-legendary items are in; the Golden Spatula and other modes' 22xxxx-only rows are out
    for (const name of ["Ultra Hydra", "Void Immolation", "Wooglet's Witchcap", "Runaan's Hurricane", "Rite of Ruin"]) expect(names).toContain(name);
    for (const name of ["The Golden Spatula", "Goredrinker", "Prowler's Claw", "Liandry's Anguish", "Legendary Mage Item"]) expect(names).not.toContain(name);
    // Mayhem-exclusive items read their base row (the build feed records 3039, never 223039)
    expect(items.find((it) => it.name === "Atma's Reckoning")?.id).toBe(3039);
    // the four stats outside the list really are item stats, not typos
    for (const n of NOT_UPGRADED) expect(UPGRADE_OF_STAT[n]).toBeUndefined();
  });

  it("marks a row panel-checked only while today's gains equal what the panel showed", () => {
    expect(panelChecked("3153", upgradeRow(BOTRK, WOD))).toBe(true);
    expect(panelChecked("2517", upgradeRow(HUNGER, WOD))).toBe(true);
    expect(panelChecked("6621", upgradeRow(DAWNCORE, WOD))).toBe(true);
    // a patch that moves one Upgrade value drops the mark
    expect(panelChecked("2517", upgradeRow(HUNGER, { ...WOD, upgrades: { ...WOD.upgrades, UpgradeAD: 35 } }))).toBe(false);
    expect(panelChecked("3089", upgradeRow(HUNGER, WOD))).toBe(false);
    // and the live data still matches all three
    const wod = readWodConstants()!;
    for (const id of Object.keys(PANEL_CHECKED)) expect(panelChecked(id, upgradeRow(itemStatParts(itemTooltip(Number(id), "en")), wod))).toBe(true);
  });

  it("moves the stored patch to previous only when the patch changes", () => {
    const a = { patch: "26.23", gains: { "1": { FlatPhysicalDamageMod: 3 } } };
    const b = { patch: "26.24", gains: { "1": { FlatPhysicalDamageMod: 2.5 } } };
    expect(nextWodChanges(null, a)).toEqual({ current: a, previous: null });
    const first = nextWodChanges({ current: a, previous: null }, b);
    expect(first).toEqual({ current: b, previous: a });
    // a second run on 26.24 keeps 26.23 as the comparison
    const rerun = { patch: "26.24", gains: { "1": { FlatPhysicalDamageMod: 2.5 }, "2": { FlatMagicDamageMod: 5 } } };
    expect(nextWodChanges(first, rerun)).toEqual({ current: rerun, previous: a });
  });

  it("labels only the rows the latest patch moved, with the older numbers", () => {
    const hunger = upgradeRow(HUNGER, WOD); // 3 AD / 2.5% omnivamp
    const was = (gains: Record<string, number>, prevPatch = "26.23", curPatch = "26.24"): WodChanges => ({
      current: { patch: curPatch, gains: {} },
      previous: { patch: prevPatch, gains: { "2517": gains } },
    });
    expect(wodRowChange("2517", hunger, was({ FlatPhysicalDamageMod: 3, PercentOmnivampMod: 2.5 }), "26.24")).toBeNull();
    const moved = wodRowChange("2517", hunger, was({ FlatPhysicalDamageMod: 4, PercentOmnivampMod: 2.5 }), "26.24");
    expect(moved).toEqual({ patch: "26.24", since: "26.23", before: { FlatPhysicalDamageMod: 4, PercentOmnivampMod: 2.5 } });
    // not in the older list: labelled, no old numbers
    expect(wodRowChange("9999", hunger, was({}), "26.24")).toEqual({ patch: "26.24", since: "26.23", before: null });
    // a changes file about another patch (its lane failed) labels nothing
    expect(wodRowChange("2517", hunger, was({ FlatPhysicalDamageMod: 4 }), "26.25")).toBeNull();
    expect(wodRowChange("2517", hunger, null, "26.24")).toBeNull();
    // the old numbers go back into Riot's own lines
    const before = withGains("gap" in hunger ? [] : hunger.gains, moved!.before!);
    expect(gainsByStat({ gains: before, fixed: [], shares: 2 })).toEqual({ FlatPhysicalDamageMod: 4, PercentOmnivampMod: 2.5 });
    expect(before.filter((p) => typeof p === "string").join("")).toContain("Attack Damage");
  });

  it("keeps a changes file that matches the published table", () => {
    const changes = readWodChanges();
    const wod = readWodConstants();
    if (!changes || !wod?.goldValue || changes.current.patch !== wod.patch) return; // a failed optional lane: pages label nothing
    const items = JSON.parse(readFileSync("public/data/items.json", "utf-8")) as ItemsFile;
    expect(changes.current.gains).toEqual(wodGainTable(items, wod));
    if (changes.previous) expect(changes.previous.patch).not.toBe(changes.current.patch);
  });
});
