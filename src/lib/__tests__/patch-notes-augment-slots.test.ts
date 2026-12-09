import { describe, expect, test } from "vitest";
import type { TooltipEntry, TooltipPart, TooltipValue } from "@/lib/game-tooltips/data";
import { binHash, diffAugmentSlots, tooltipClauses } from "@/lib/patch-notes/augment-slots";

// Fixtures copied from public/data/game-tooltips/en.json (26.23 refresh) and
// public/data/patch-notes.json / pbe-preview.json, so the test does not move
// with the next data refresh.
const BOOM: TooltipEntry = {
  text: [
    "After casting an Ability, your next Attack within ",
    { b: [6.0], n: "Charge_Duration" },
    " seconds is faster, deals <magicDamage>",
    {
      split: [
        { lv: [50.0, 175.0], r: [{ s: "ap", c: [0.25], u: "pct" }, { s: "bonus_ad", c: [0.4], u: "pct" }] },
        { lv: [25.0, 87.5], r: [{ s: "ap", c: [0.125], u: "pct" }, { s: "bonus_ad", c: [0.2], u: "pct" }] },
      ],
      n: "Calc_Damage",
    },
    " magic damage</magicDamage> <OnHit>%i:OnHit% On-Hit</OnHit>, and grants you <speed>",
    { lv: [75.0, 150.0], pct: true, n: "Calc_Move_Speed" },
    " Move Speed</speed> decaying over ",
    { b: [2.0], n: "Move_Speed_Duration" },
    " seconds.",
  ],
};

const BRASS_BLAST: TooltipEntry = {
  text: [
    "Replace a Summoner Spell with <spellName>Brass Blast</spellName>.<br><br><charge>Begin Charging</charge>: Charge up a large trumpet for up to ",
    { b: [1.5], n: "ChargeTimeTT" },
    " seconds.<br><br><release>Release: Blow the trumpet, </release> <status>Knock Back</status> and deal between <magicDamage>",
    { lv: [120.0, 140.0], r: [{ s: "ap", c: [0.5], u: "pct" }, { s: "bonus_ad", c: [0.7], u: "pct" }], n: "BrassBlastDamage_Min" },
    " to ",
    { lv: [200.0, 600.0], r: [{ s: "ap", c: [0.8], u: "pct" }, { s: "bonus_ad", c: [1.15], u: "pct" }], n: "BrassBlastDamage_Max" },
    " magic damage</magicDamage> based on charge time. <br><br><rules>Minimum Charge Time: ",
    { b: [0.25], n: "MinChargeTimeTT" },
    " seconds</rules>",
  ],
};

const values = (clause: TooltipPart[]) => clause.filter((part): part is TooltipValue => typeof part !== "string");
const changed = (clauses: TooltipPart[][]) => clauses.flatMap(values).filter((value) => value.was);

describe("binHash", () => {
  test("is Riot's FNV-1a of the lower-cased name, as CommunityDragon prints unknown names", () => {
    // pbe-preview.json 26.24 hashes against slot names in the live tooltips
    expect(binHash("Calc_APPerMana")).toBe("f717dc88");
    expect(binHash("BrassBlastDamage_Min")).toBe("24319826");
    expect(binHash("BrassBlastDamage_Max")).toBe("3646cf34");
    expect(binHash("Calc_Bonus_AD")).toBe("cdab7380");
    expect(binHash("Calc_Damage_Consume")).toBe("0c0f49f5");
  });
});

describe("tooltipClauses", () => {
  test("cuts at line breaks and sentence ends, keeping values in place", () => {
    const clauses = tooltipClauses(BRASS_BLAST.text);
    expect(clauses).toHaveLength(4);
    expect(values(clauses[2]).map((value) => value.n)).toEqual(["BrassBlastDamage_Min", "BrassBlastDamage_Max"]);
  });
});

describe("diffAugmentSlots", () => {
  test("live patch: The Boom and the Bass reads as Riot's sentence with the damage old → new", () => {
    // patch-notes.json 26.23
    const diff = diffAugmentSlots(
      [
        { label: "formulas.Calc_Damage.0.EndValue", before: "200.0", after: "175.0" },
        { label: "formulas.Calc_Damage.1.Coefficient", before: "0.5", after: "0.4" },
        { label: "formulas.Calc_Damage.2.Coefficient", before: "0.3", after: "0.25" },
      ],
      BOOM,
      BOOM,
      "after",
    );
    expect(diff.named).toBe(3);
    expect(diff.unnamed).toEqual([]);
    const [value] = changed(diff.clauses);
    expect(value.n).toBe("Calc_Damage");
    expect(value.split?.[0].lv).toEqual([50, 175]);
    expect(value.was?.split?.[0]).toEqual({
      lv: [50, 200],
      r: [{ s: "ap", c: [0.3], u: "pct" }, { s: "bonus_ad", c: [0.5], u: "pct" }],
    });
    // Ranged keeps Riot's fixed half of the melee numbers.
    expect(value.was?.split?.[1].lv).toEqual([25, 100]);
    expect(value.was?.split?.[1].r?.map((r) => r.c?.[0])).toEqual([0.15, 0.25]);
  });

  test("PBE preview: hashed and sub-spell keys collapse into the two damage slots", () => {
    const pairs: [string, number, number][] = [
      ["0.EndValue", 140, 160],
      ["0.StartValue", 120, 90],
      ["1.Coefficient", 0.5, 0.6],
      ["2.Coefficient", 0.7, 0.8],
    ];
    const maxPairs: [string, number, number][] = [
      ["0.EndValue", 600, 700],
      ["1.Coefficient", 0.8, 0.9],
      ["2.Coefficient", 1.15, 1.25],
    ];
    const metrics = [
      ...pairs.map(([field, before, after]) => ({ label: `formulas.Augment_BrassBlast_ChargeUp.{24319826}.${field}`, before, after })),
      ...maxPairs.map(([field, before, after]) => ({ label: `formulas.Augment_BrassBlast_ChargeUp.{3646cf34}.${field}`, before, after })),
      ...pairs.map(([field, before, after]) => ({ label: `formulas.{24319826}.${field}`, before, after })),
      ...maxPairs.map(([field, before, after]) => ({ label: `formulas.{3646cf34}.${field}`, before, after })),
    ];
    const diff = diffAugmentSlots(metrics, BRASS_BLAST, BRASS_BLAST, "before");
    expect(diff.named).toBe(7);
    expect(diff.unnamed).toEqual([]);
    expect(diff.clauses).toHaveLength(1);
    const [min, max] = changed(diff.clauses);
    // Riot 26.24: Brass Blast 90-160 / 200-700 + ratios
    expect(min.lv).toEqual([90, 160]);
    expect(min.r?.map((r) => r.c?.[0])).toEqual([0.6, 0.8]);
    expect(min.was?.lv).toEqual([120, 140]);
    expect(max.lv).toEqual([200, 700]);
    expect(max.r?.map((r) => r.c?.[0])).toEqual([0.9, 1.25]);
  });

  test("a percent slot is matched in its printed units", () => {
    const bigShot: TooltipEntry = {
      text: ["Gain <scaleAD>", { b: [25.0], pct: true, n: "Calc_Bonus_AD" }, " bonus Attack Damage</scaleAD>."],
    };
    const diff = diffAugmentSlots(
      [
        { label: "formulas.{cdab7380}.0.Number", before: 0.25, after: 0.1 },
        { label: "values.FlatAD", before: null, after: 40 },
      ],
      bigShot,
      bigShot,
      "before",
    );
    expect(changed(diff.clauses)[0].b).toEqual([10]);
    expect(changed(diff.clauses)[0].was?.b).toEqual([25]);
    // FlatAD is not in the live tooltip: it gets no label.
    expect(diff.unnamed).toEqual([{ key: "FlatAD", before: null, after: 40 }]);
  });

  test("a number that does not equal the tooltip's side is not joined", () => {
    const diff = diffAugmentSlots(
      [{ label: "formulas.Calc_Damage.0.EndValue", before: "200.0", after: "180.0" }],
      BOOM,
      BOOM,
      "after",
    );
    expect(diff.clauses).toEqual([]);
    expect(diff.unnamed).toHaveLength(1);
  });

  test("two ratios with the same number leave the change unnamed", () => {
    const twin: TooltipEntry = {
      text: ["Deal ", { b: [10], r: [{ s: "ap", c: [0.4], u: "pct" }, { s: "bonus_ad", c: [0.4], u: "pct" }], n: "Damage" }, " damage."],
    };
    const diff = diffAugmentSlots([{ label: "formulas.Damage.1.Coefficient", before: 0.3, after: 0.4 }], twin, twin, "after");
    expect(diff.named).toBe(0);
    expect(diff.unnamed).toHaveLength(1);
  });

  test("a value with no tooltip slot stays unnamed, and text metrics pass through", () => {
    const diff = diffAugmentSlots(
      [
        { label: "values.AuraCooldown", before: "90.0", after: "70.0" },
        { label: "tooltip", before: "a", after: "b" },
      ],
      BOOM,
      BOOM,
      "after",
    );
    expect(diff.unnamed).toEqual([{ key: "AuraCooldown", before: "90.0", after: "70.0" }]);
    expect(diff.rest.map((metric) => metric.label)).toEqual(["tooltip"]);
  });

  test("a formula whose shape changed (a part added) is not drawn", () => {
    const takeem: TooltipEntry = {
      text: ["deal ", { split: [{ b: [17.0], pct: true }, { b: [8.5], pct: true }], n: "Calc_Damage_Consume" }, " missing Health."],
    };
    const diff = diffAugmentSlots(
      [
        { label: "formulas.{0c0f49f5}.0.EndValue", before: null, after: 275 },
        { label: "formulas.{0c0f49f5}.0.Number", before: 0.17, after: null },
      ],
      takeem,
      takeem,
      "before",
    );
    expect(diff.clauses).toEqual([]);
    expect(diff.unnamed.map((change) => change.key)).toEqual(["Calc_Damage_Consume.0.EndValue", "Calc_Damage_Consume.0.Number"]);
  });

  test("a parenthesised line keeps the sentence it explains (26.23 No Mana, No Problem)", () => {
    const noMana: TooltipEntry = {
      text: [
        "<scaleMana>%i:scaleMana% Mana</scaleMana> from your items is converted into <scaleAP>%i:scaleAP% Ability Power</scaleAP>.<br>(<scaleMana>",
        { b: [10.0], n: "Calc_ManaToAP" },
        " Mana</scaleMana> to <scaleAP>",
        { b: [1.0], n: "Calc_APPerMana" },
        " Ability Power</scaleAP>)<br><br>Increase your total <scaleAP>Ability Power by ",
        { b: [15.0], n: "APAmp" },
        "%</scaleAP>.",
      ],
    };
    const diff = diffAugmentSlots([{ label: "formulas.{f717dc88}.0.Number", before: "0.8", after: "1.0" }], noMana, noMana, "after");
    expect(diff.clauses).toHaveLength(2);
    expect(diff.clauses[0][0]).toContain("from your items is converted into");
    expect(changed(diff.clauses)[0].was?.b).toEqual([0.8]);
  });
});
