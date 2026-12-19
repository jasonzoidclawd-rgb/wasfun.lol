import { describe, expect, it } from "vitest";
import fixture from "./__fixtures__/crit-26.24.json";
import type { TooltipFileLike } from "./evaluate";
import { evaluateTree } from "./evaluate";
import { critSheet, explainCrit } from "./crit";

const file = fixture as unknown as TooltipFileLike;
const headshot = () => {
  const part = file.spells!.caitlyn.P.text.find((p) => typeof p !== "string" && p.n === "HeadShotBonusDamage");
  if (!part || typeof part === "string" || !part.x) throw new Error("fixture lost Caitlyn's headshot formula");
  return part.x;
};

// Caitlyn at 18 with Infinity Edge, Lord Dominik's Regards and Rapid Firecannon (3031, 3036, 3094),
// It's Critical and Jeweled Gauntlet at 0 AP: 25 + 25 + 25 + 50 + 25 = 150 raw crit chance.
const build = { items: ["3031", "3036", "3094"], augments: ["its-critical", "jeweled-gauntlet"], ap: 0 };

describe("crit stat sheet", () => {
  it("sums crit chance from Riot's own values and keeps raw and capped apart", () => {
    const sheet = critSheet(file, build);
    expect(sheet.rawCritChance).toBeCloseTo(1.5);
    expect(sheet.critChance).toBe(1);
    expect(sheet.sources.map((s) => s.from)).toEqual([
      "item 3031", "item 3036", "item 3094", "augment its-critical", "augment jeweled-gauntlet",
    ]);
    expect(sheet.bonusCritDamage).toBeCloseTo(0.3);
  });

  it("reports the base crit multiplier as a gap instead of filling 175% or 200%", () => {
    const sheet = critSheet(file, build);
    expect(sheet.baseCritDamage).toBeNull();
    expect(sheet.critDamage).toBeNull();
    expect(sheet.gaps.join(" ")).toMatch(/critDamageMultiplier/);
  });

  it("takes the base from the champion record when given and marks the sum as ours", () => {
    // Caitlyn's CharacterRecord states critDamageMultiplier 2.0 (16.24 game files); Infinity Edge adds 0.3.
    const sheet = critSheet(file, { ...build, baseCritDamage: 2 });
    expect(sheet.baseCritDamage).toBe(2);
    expect(sheet.critDamage).toBeCloseTo(2.3);
    expect(sheet.gaps.join(" ")).not.toMatch(/critDamageMultiplier/);
    const step = explainCrit(file, { ...build, baseCritDamage: 2 }).find((s) => s.id === "crit-damage")!;
    expect(step.value).toBeCloseTo(2.3);
    expect(step.label).toBe("unverified");
    expect(step.source).toMatch(/adding them is not stated/);
  });
});

describe("Riot formula evaluation", () => {
  it("returns a gap for Caitlyn's headshot while crit damage is unknown", () => {
    const out = evaluateTree(headshot(), { stats: { ad: 300, crit_chance: 1 }, rank: 1, level: 18 });
    expect(out).toEqual({ ok: false, gap: expect.stringMatching(/crit_damage/) });
  });

  it("computes Riot's headshot formula once every input is given", () => {
    // AD × (0.8 + 0.8 × crit chance × (crit damage − 1)) at level 13+: 300 × (0.8 + 0.8 × 1 × 1.05)
    const out = evaluateTree(headshot(), { stats: { ad: 300, crit_chance: 1, crit_damage: 2.05 }, rank: 1, level: 18 });
    expect(out.ok && out.value).toBeCloseTo(492);
    const level6 = evaluateTree(headshot(), { stats: { ad: 300, crit_chance: 0, crit_damage: 2.05 }, rank: 1, level: 6 });
    expect(level6.ok && level6.value).toBeCloseTo(180);
  });
});

describe("crit explanation", () => {
  it("labels every step and stops at the gaps", () => {
    const steps = explainCrit(file, { ...build, augments: [...build.augments, "upgrade-infinity-edge"] });
    const byId = Object.fromEntries(steps.map((s) => [s.id, s]));
    expect(byId["raw-crit"].value).toBeCloseTo(1.5);
    expect(byId["raw-crit"].label).toBe("unverified");
    expect(byId["capped-crit"].value).toBe(1);
    expect(byId["excoriate"].value).toBeNull();
    expect(byId["excoriate"].reason).toMatch(/raw or capped/);
    expect(byId["excoriate"].range).toEqual({ ifRaw: 0.75, ifCapped: 0.5 });
    expect(byId["jeweled-gauntlet"].label).toBe("official");
    for (const step of steps) expect(["official", "unverified", "gap"]).toContain(step.label);
  });

  it("shows a value the raw record states and the tooltip never mentions, without applying it", () => {
    const augments = ["upgrade-infinity-edge"];
    // kiwi.bin 16.24: ARAM_Upgrade_IE DataValues BonusCritDMG 0.1, absent from the tooltip text.
    const raw = { ARAM_Upgrade_IE: { values: { BonusCritDMG: 0.1, CritChanceToDamage: 0.5 } } };
    const steps = explainCrit(file, { ...build, augments, baseCritDamage: 2 }, raw);
    const hidden = steps.find((s) => s.id === "upgrade-ie-untold")!;
    expect(hidden.value).toBe(0.1);
    expect(hidden.label).toBe("unverified");
    expect(hidden.reason).toMatch(/tooltip/);
    // Not added to crit damage: whether the game applies it is unknown.
    expect(steps.find((s) => s.id === "crit-damage")!.value).toBeCloseTo(2.3);
    expect(explainCrit(file, { ...build, augments }).some((s) => s.id === "upgrade-ie-untold")).toBe(false);
  });
});
