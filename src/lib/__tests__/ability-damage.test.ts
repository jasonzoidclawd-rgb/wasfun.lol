import { describe, expect, it } from "vitest";
import { isFlatDamageRow, levelUpDamage, levelUpNumbers, mayhemCooldown, spellObject, type BinSpell } from "../../../scripts/ability-damage";

// Trimmed from the 26.22 champion bins (CommunityDragon). Each spell keeps its
// LevelUp list and the DataValues it names; everything else is left out.
const spell = (
  values: Record<string, number[]>,
  rows: NonNullable<NonNullable<NonNullable<NonNullable<BinSpell["mClientData"]>["mTooltipData"]>["mLists"]>["LevelUp"]>["Elements"],
  extra: Partial<BinSpell> = {},
  levelCount?: number,
): BinSpell => ({
  DataValues: Object.entries(values).map(([name, v]) => ({ name, values: v })),
  mClientData: { mTooltipData: { mLists: { LevelUp: { Elements: rows, ...(levelCount ? { levelCount } : {}) } } } },
  ...extra,
});

describe("levelUpDamage (abilities.json stats.baseDamage)", () => {
  it("reads Fiddlesticks R's damage per second, not the unused mEffectAmount row", () => {
    const r = spell(
      { DamagePerSecond: [50, 150, 250, 350, 450, 550, 650] },
      [{ type: "DamagePerSecond", typeIndex: 1, nameOverride: "Spell_ListType_DamagePerSecond" }, { type: "Cooldown" }],
      { mEffectAmount: [{ value: [125, 125, 225, 325, 0, 0, 0] }] },
      3,
    );
    expect(levelUpDamage(r)).toEqual([150, 250, 350]);
  });

  it("ends the ladder at the spell's last real rank", () => {
    // An ultimate's DataValues carry ranks the game never reaches (Fiddlesticks R
    // 450, 550): Riot's level-up list says how many ranks the spell has.
    const row = [{ type: "Damage", nameOverride: "Spell_ListType_Damage" }];
    expect(levelUpDamage(spell({ Damage: [0, 40, 100, 160, 220, 280, 340] }, row, {}, 4))).toEqual([40, 100, 160, 220]); // Karma R
    expect(levelUpDamage(spell({ Damage: [0, 20, 36, 52, 68, 84, 100] }, row, {}, 6))).toEqual([20, 36, 52, 68, 84, 100]); // Udyr R
    // No declared count: the five ranks of a basic ability.
    expect(levelUpDamage(spell({ Damage: [0, 20, 36, 52, 68, 84, 100] }, row))).toEqual([20, 36, 52, 68, 84]);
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

describe("levelUpNumbers ratios (abilities.json stats.*Ratio)", () => {
  const flat = (v: number) => [v, v, v, v, v, v, v];

  it("takes the ratio from the calculation whose base is the damage row, in the same unit", () => {
    // Fiddlesticks R 26.22: 150/250/350 (+50% AP) per second; the tick is x0.25, the total x5.
    const r = spell({ DamagePerSecond: [50, 150, 250, 350, 450, 550, 650], APRatio: flat(0.5), Duration: flat(5) },
      [{ type: "DamagePerSecond", nameOverride: "Spell_ListType_DamagePerSecond" }, { type: "Cooldown" }],
      { mSpellCalculations: {
        DamageDone: { __type: "GameCalculation", mMultiplier: { __type: "NumberCalculationPart", mNumber: 0.25 }, mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "DamagePerSecond" },
          { __type: "StatByNamedDataValueCalculationPart", mDataValue: "APRatio" }] },
        TotalDamage: { __type: "GameCalculationModified", mModifiedGameCalculation: "PerSecond",
          mMultiplier: { __type: "NamedDataValueCalculationPart", mDataValue: "Duration" } },
        PerSecond: { __type: "GameCalculation", mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "DamagePerSecond" },
          { __type: "StatByNamedDataValueCalculationPart", mDataValue: "APRatio" }] } } });
    expect(levelUpNumbers(r).ratios).toEqual({ apRatio: 0.5 });
  });

  it("reads total and bonus AD from mStatFormula, and scales a per-hit ratio by the row", () => {
    // Renekton W: two hits of 5-65 (+75% AD), Riot's row shows the pair.
    const w = spell({ BaseDamagePerHit: [-10, 5, 20, 35, 50, 65, 80], TotalADPerHit: flat(0.75) },
      [{ type: "BaseDamagePerHit", nameOverride: "Spell_ListType_Damage", multiplier: 2 }],
      { mSpellCalculations: { HitDamage: { __type: "GameCalculation", mFormulaParts: [
        { __type: "NamedDataValueCalculationPart", mDataValue: "BaseDamagePerHit" },
        { __type: "StatByNamedDataValueCalculationPart", mDataValue: "TotalADPerHit", mStat: 2 }] } } });
    expect(levelUpNumbers(w).ratios).toEqual({ totalAdRatio: 1.5 });
    const bonus = spell({ Base: [0, 100, 150, 200, 250, 300, 350] }, [{ type: "Damage", nameOverride: "Spell_ListType_Damage" }],
      { mSpellCalculations: { Damage: { __type: "GameCalculation", mFormulaParts: [
        { __type: "NamedDataValueCalculationPart", mDataValue: "Base" },
        { __type: "StatByCoefficientCalculationPart", mStat: 2, mStatFormula: 2, mCoefficient: 1.2 },
        { __type: "AbilityResourceByCoefficientCalculationPart", mCoefficient: 0.03 }] } } });
    expect(levelUpNumbers(bonus)).toEqual({ baseDamage: [100, 150, 200, 250, 300], ratios: { adRatio: 1.2 } }); // mana ratio left out
  });

  it("finds a ratio-only hit through Riot's ratio row (Darius W)", () => {
    const w = spell({ ADRatio: [1.5, 1.4, 1.45, 1.5, 1.55, 1.6, 1.65] },
      [{ type: "ADRatio", nameOverride: "Spell_ListType_TotalADScalar", multiplier: 100 }],
      { mSpellCalculations: { EmpoweredAttackDamage: { __type: "GameCalculation", mFormulaParts: [
        { __type: "StatByNamedDataValueCalculationPart", mDataValue: "ADRatio", mStat: 2 }] } } });
    expect(levelUpNumbers(w)).toEqual({ ratios: { totalAdRatio: 1.4 } });
  });

  it("takes the calculation Riot's row means when several share its base", () => {
    // Pantheon Q: the row is TapDamage; the hold (thrown) spear has the same base and an AP ratio.
    const q = spell({ HoldDamage: [40, 70, 100, 130, 160, 190, 220], TapDamage: [40, 70, 100, 130, 160, 190, 220] },
      [{ type: "TapDamage", nameOverride: "Spell_PantheonQWrapper_MeleeDamage" }],
      { mSpellCalculations: {
        HoldDamageCalc: { __type: "GameCalculation", mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "HoldDamage" },
          { __type: "StatByCoefficientCalculationPart", mStat: 2, mStatFormula: 2, mCoefficient: 1.15 },
          { __type: "StatByCoefficientCalculationPart", mCoefficient: 0.5 }] },
        TapDamageCalc: { __type: "GameCalculation", mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "TapDamage" },
          { __type: "StatByCoefficientCalculationPart", mStat: 2, mStatFormula: 2, mCoefficient: 1.15 }] } } });
    expect(levelUpNumbers(q).ratios).toEqual({ adRatio: 1.15 });
    // Qiyana W: both read BaseDamage; the row's label is "On-Hit Damage".
    const w = spell({ BaseDamage: [0, 8, 16, 24, 32, 40, 48], OnHitAPRatio: flat(0.45), OnHitADRatio: flat(0.2) },
      [{ type: "BaseDamage", nameOverride: "Spell_ListType_OnHitDamage" }],
      { mSpellCalculations: {
        CleaveDamage: { __type: "GameCalculation", mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "BaseDamage" },
          { __type: "StatByCoefficientCalculationPart", mStat: 2, mStatFormula: 2, mCoefficient: 1 }] },
        OnHitDamage: { __type: "GameCalculation", mFormulaParts: [
          { __type: "NamedDataValueCalculationPart", mDataValue: "BaseDamage" },
          { __type: "StatByNamedDataValueCalculationPart", mDataValue: "OnHitAPRatio" },
          { __type: "StatByNamedDataValueCalculationPart", mDataValue: "OnHitADRatio", mStat: 2, mStatFormula: 2 }] } } });
    expect(levelUpNumbers(w).ratios).toEqual({ apRatio: 0.45, adRatio: 0.2 });
  });

  it("gives no ratio for a row shown as a percent", () => {
    // Illaoi E: 25-45% of damage echoes (+8% per 100 AD); the feed had totalAdRatio 0.001.
    const e = spell({ BaseDamageTransferPercent: [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5] },
      [{ type: "EchoPercent", nameOverride: "Spell_ListType_IllaoiDamageEcho", multiplier: 100 }],
      { mSpellCalculations: { EchoPercent: { __type: "GameCalculation", mFormulaParts: [
        { __type: "NamedDataValueCalculationPart", mDataValue: "BaseDamageTransferPercent" },
        { __type: "StatByCoefficientCalculationPart", mStat: 2, mCoefficient: 0.0008 }] } } });
    expect(levelUpNumbers(e)).toEqual({ ratios: {} });
  });

  it("gives a shield its own ratio and a spell with no level-up list none", () => {
    const shield = spell({ ShieldBase: [0, 60, 85, 110, 135, 160, 185], ShieldAP: flat(0.4) },
      [{ type: "ShieldBase", nameOverride: "Spell_ListType_ShieldAmount" }],
      { mSpellCalculations: { Shield: { __type: "GameCalculation", mFormulaParts: [
        { __type: "NamedDataValueCalculationPart", mDataValue: "ShieldBase" },
        { __type: "StatByNamedDataValueCalculationPart", mDataValue: "ShieldAP" }] } } });
    expect(levelUpNumbers(shield)).toEqual({ ratios: { apRatio: 0.4 } });
    // Zilean E's old apRatio 1 was a top-level mCoefficient on a slow.
    expect(levelUpNumbers({ ...spell({}, []), mSpellCalculations: {} })).toEqual({ ratios: {} });
  });
});

describe("spellObject (which bin object a slot's spell is)", () => {
  it("finds a spell whose record name differs from its path in letter case", () => {
    // Naafiri 26.22: the R slot's record name is "NaafiriWAbility/Naafiriw"; the feed had no numbers for her R.
    const bin = {
      "Characters/Naafiri/Spells/NaafiriWAbility/NaafiriWRecast": { id: "recast" },
      "Characters/Naafiri/Spells/NaafiriWAbility/NaafiriW": { id: "hounds-pursuit" },
      "Characters/Naafiri/Spells/NaafiriRAbility/NaafiriR": { id: "call-of-the-pack" },
    };
    expect(spellObject(bin, "NaafiriWAbility/Naafiriw")).toEqual({ id: "hounds-pursuit" });
    expect(spellObject(bin, "NaafiriRAbility/NaafiriR")).toEqual({ id: "call-of-the-pack" });
    expect(spellObject(bin, "NaafiriEAbility/NaafiriE")).toBeUndefined();
  });
});

describe("mayhemCooldown (the cooldown list ARAM: Mayhem uses)", () => {
  // Ashe W 26.23: Rift 18/14.5/11/7.5/4, Mayhem 18/17/16/15/14 (the override field is printed as a hash).
  const rift = [18, 18, 14.5, 11, 7.5, 4, 4];
  const mayhem = [18, 18, 17, 16, 15, 14, 14];

  it("takes Mayhem's list over the Rift's, under either spelling of the field", () => {
    expect(mayhemCooldown({ cooldownTime: rift, "{f9c2333e}": { cherry: { value: [9] }, Kiwi: { value: mayhem } } })).toEqual(mayhem);
    expect(mayhemCooldown({ cooldownTime: rift, cooldownTimeModeOverride: { "{bffdf499}": { value: mayhem } } })).toEqual(mayhem);
  });

  it("keeps the Rift's list when only another mode overrides it", () => {
    expect(mayhemCooldown({ cooldownTime: rift, "{f9c2333e}": { cherry: { value: [9] } } })).toEqual(rift);
    expect(mayhemCooldown({ cooldownTime: rift })).toEqual(rift);
    expect(mayhemCooldown({})).toBeUndefined();
  });

  // Charge spells (26.23 bins, CommunityDragon): cooldownTime is only the lock
  // between two casts; a charge comes back after mAmmoRechargeTime.
  it("gives a charge spell its recharge time, not the lock between casts", () => {
    // Ashe E: 5 s between casts, a charge every 90/80/70/60/50 s.
    expect(mayhemCooldown({
      cooldownTime: [5, 5, 5, 5, 5, 5, 5],
      mMaxAmmo: [2, 2, 2, 2, 2, 2, 2],
      mAmmoRechargeTime: [100, 90, 80, 70, 60, 50, 50],
    })).toEqual([100, 90, 80, 70, 60, 50, 50]);
    // Gangplank E has no cooldownTime at all.
    expect(mayhemCooldown({
      mMaxAmmo: [3, 3, 3, 3, 3, 3, 3],
      mAmmoRechargeTime: [18, 17, 16, 15, 14, 13, 13],
    })).toEqual([18, 17, 16, 15, 14, 13, 13]);
  });

  it("takes Mayhem's own recharge list when the spell has one", () => {
    // Bard W 26.23: a shrine every 18 s on the Rift, 10 s in Mayhem (field printed as {b08bc498}).
    // Teemo R's only override is another mode ({a110bc47}), so the Rift's list stands.
    expect(mayhemCooldown({
      mMaxAmmo: [2, 2, 2, 2, 2, 2, 2],
      mAmmoRechargeTime: [18, 18, 18, 18, 18, 18, 18],
      "{b08bc498}": { cherry: { value: [10] }, Kiwi: { value: [10, 10, 10, 10, 10, 10, 10] } },
    })).toEqual([10, 10, 10, 10, 10, 10, 10]);
    expect(mayhemCooldown({
      cooldownTime: [0.25, 0.25, 0.25, 0.25],
      mMaxAmmo: [3, 3, 3, 3],
      mAmmoRechargeTime: [0, 35, 30, 25],
      "{b08bc498}": { "{a110bc47}": { value: [0, 40, 35, 30] } },
    })).toEqual([0.25, 35, 30, 25]);
  });

  it("keeps the longer cooldown when a charge spell's own cooldown is the real one", () => {
    // LeBlanc R: 45/35/25 s, charges back after 5 s. Warwick W: 80..40 s, 3 s.
    expect(mayhemCooldown({
      cooldownTime: [45, 45, 35, 25, 25, 25, 25],
      mMaxAmmo: [2, 2, 2, 2, 2, 2, 2],
      mAmmoRechargeTime: [5, 5, 5, 5, 5, 5, 5],
    })).toEqual([45, 45, 35, 25, 25, 25, 25]);
    // One charge is no charge system: the cast cooldown stands.
    expect(mayhemCooldown({ cooldownTime: [8, 8], mMaxAmmo: [1, 1], mAmmoRechargeTime: [30, 30] })).toEqual([8, 8]);
  });
});
