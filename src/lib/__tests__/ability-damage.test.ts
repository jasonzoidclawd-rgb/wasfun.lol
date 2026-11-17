import { describe, expect, it } from "vitest";
import { isFlatDamageRow, levelUpDamage, type BinSpell } from "../../../scripts/ability-damage";

// Trimmed from the 26.22 champion bins (CommunityDragon). Each spell keeps its
// LevelUp list and the DataValues it names; everything else is left out.
const spell = (
  values: Record<string, number[]>,
  rows: NonNullable<NonNullable<NonNullable<NonNullable<BinSpell["mClientData"]>["mTooltipData"]>["mLists"]>["LevelUp"]>["Elements"],
  extra: Partial<BinSpell> = {},
): BinSpell => ({
  DataValues: Object.entries(values).map(([name, v]) => ({ name, values: v })),
  mClientData: { mTooltipData: { mLists: { LevelUp: { Elements: rows } } } },
  ...extra,
});

describe("levelUpDamage (abilities.json stats.baseDamage)", () => {
  it("reads Fiddlesticks R's damage per second, not the unused mEffectAmount row", () => {
    const r = spell(
      { DamagePerSecond: [50, 150, 250, 350, 450, 550, 650] },
      [{ type: "DamagePerSecond", typeIndex: 1, nameOverride: "Spell_ListType_DamagePerSecond" }, { type: "Cooldown" }],
      { mEffectAmount: [{ value: [125, 125, 225, 325, 0, 0, 0] }] },
    );
    expect(levelUpDamage(r)?.slice(0, 3)).toEqual([150, 250, 350]);
  });

  it("gives no damage for a ratio, a duration, a slow or a percent echo", () => {
    // Darius W: Total AD Ratio 140-160% (shown ×100); the feed had 90 (the slow).
    expect(levelUpDamage(spell({ ADRatio: [1.5, 1.4, 1.45, 1.5, 1.55, 1.6, 1.65] },
      [{ type: "ADRatio", nameOverride: "Spell_ListType_TotalADScalar", multiplier: 100 }]))).toBeUndefined();
    // Illaoi E: 25-45% of damage echoes, a transfer ratio.
    expect(levelUpDamage(spell({ BaseDamageTransferPercent: [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5] },
      [{ type: "BaseDamageTransferPercent", nameOverride: "Spell_ListType_IllaoiDamageEcho", multiplier: 100 }]))).toBeUndefined();
    // Zilean E: a slow and a speed-up; the feed had 2.5 (the duration).
    expect(levelUpDamage(spell({ SpeedAmount: [25, 40, 55, 70, 85, 99, 114], Duration: [2.5, 2.5, 2.5, 2.5, 2.5, 2.5, 2.5] },
      [{ type: "SpeedAmount", nameOverride: "Spell_ListType_Slow" }, { type: "SpeedAmount", nameOverride: "Spell_ListType_MovementSpeed" }]))).toBeUndefined();
    // Shen W: only a cooldown ranks up; the feed had 1.75 (the zone duration).
    expect(levelUpDamage(spell({ ZoneDuration: [1.75, 1.75, 1.75, 1.75, 1.75, 1.75, 1.75] }, [{ type: "Cooldown" }]))).toBeUndefined();
    // Urgot W: "Attack Damage Per Shot" is a 20-34% AD ratio.
    expect(levelUpDamage(spell({ ADRatioTT: [0.165, 0.2, 0.235, 0.27, 0.305, 0.34, 0.375] },
      [{ type: "Cooldown" }, { type: "ADRatioTT", nameOverride: "Spell_ListType_AttackDamagePerShot" }]))).toBeUndefined();
  });

  it("applies the row's multiplier (Renekton W hits twice)", () => {
    const w = spell({ BaseDamagePerHit: [-10, 5, 20, 35, 50, 65, 80] }, [
      { type: "BaseDamagePerHit", typeIndex: 5, nameOverride: "Spell_ListType_Damage", multiplier: 2 },
      { type: "BaseDamagePerHit", typeIndex: 6, nameOverride: "Spell_ListType_EmpoweredDamage", multiplier: 3 },
    ]);
    expect(levelUpDamage(w)).toEqual([10, 40, 70, 100, 130]);
  });

  it("uses the ARAM: Mayhem (Kiwi) value over Summoner's Rift's", () => {
    const q = spell({ BaseDamage: [55, 90, 125, 160, 195, 230, 265] },
      [{ type: "Cost" }, { type: "BaseDamage", typeIndex: 1, nameOverride: "Spell_ListType_Damage" }],
      { DataValuesModeOverride: {
        ARAM: { SpellDataValues: [{ name: "BaseDamage", values: [1, 1, 1, 1, 1, 1, 1] }] },
        Kiwi: { SpellDataValues: [{ name: "BaseDamage", values: [55, 100, 145, 190, 235, 280, 325] }] } } });
    expect(levelUpDamage(q)).toEqual([100, 145, 190, 235, 280]); // Syndra Q, as the Mayhem tooltip shows
  });

  it("reads a calculation's base and leaves out its ratios", () => {
    const e = spell({ Base: [0, 60, 90, 120, 150, 180, 210], APRatio: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], Ticks: [3, 3, 3, 3, 3, 3, 3] },
      [{ type: "TotalDamage", nameOverride: "Spell_ListType_Damage" }],
      { mSpellCalculations: {
        Tick: { __type: "GameCalculation", mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "Base" },
          { __type: "StatByNamedDataValueCalculationPart", mDataValue: "APRatio" }] },
        TotalDamage: { __type: "GameCalculationModified", mModifiedGameCalculation: "Tick",
          mMultiplier: { __type: "NamedDataValueCalculationPart", mDataValue: "Ticks" } } } });
    expect(levelUpDamage(e)).toEqual([180, 270, 360, 450, 540]);
  });

  it("gives no number when the calculation cannot be read without guessing", () => {
    const p = spell({}, [{ type: "Damage", nameOverride: "Spell_ListType_Damage" }], { mSpellCalculations: {
      Damage: { __type: "GameCalculation", mFormulaParts: [{ __type: "ByCharLevelInterpolationCalculationPart" }] } } });
    expect(levelUpDamage(p)).toBeUndefined();
  });

  it("tells flat damage rows from the rest by whole words", () => {
    for (const label of ["Spell_ListType_Damage BaseDamage", "Spell_ListType_ChampionDamage RBaseDamage",
      "Spell_ListType_Damage TrampleDamage", "Spell_ViktorPowerTransfer_MissileDamage MissileDamage"]) {
      expect(isFlatDamageRow(label), label).toBe(true);
    }
    for (const label of ["Spell_ListType_MaxHealthDamage PercentHP", "Spell_ListType_MonsterDamage MonsterDamage",
      "Spell_ZedR_DetonationDamage RDamageAmp", "Spell_ListType_DamageReduction DR", "Spell_ListType_Slow SlowAmount",
      "Spell_ListType_AttackDamageBonus BonusAD"]) {
      expect(isFlatDamageRow(label), label).toBe(false);
    }
  });
});
