import { describe, expect, it } from "vitest";
import { extractBaseDamage, extractRatios, type SpellData } from "../../../scripts/ability_bin";

type Spell = NonNullable<SpellData["mSpell"]>;

const seven = (a: number, b: number, c: number) => [a, a, b, c, c, c, c];

describe("ability bin readers", () => {
  it("reads an ultimate's base damage from the data value its damage formula names", () => {
    // Lux R shape: TotalDamage = Damage + 1.2 AP, no "BaseDamage" data value
    const spell: Spell = {
      DataValues: [{ name: "Damage", values: seven(300, 400, 500), __type: "SpellDataValue" }],
      mSpellCalculations: {
        TotalDamage: {
          __type: "GameCalculation",
          mFormulaParts: [
            { __type: "NamedDataValueCalculationPart", mDataValue: "Damage" },
            { __type: "StatByCoefficientCalculationPart", mCoefficient: 1.2 },
          ],
        },
      },
    };
    expect(extractBaseDamage(spell)?.slice(0, 3)).toEqual([300, 400, 500]);
    expect(extractRatios(spell).apRatio).toBe(1.2);
  });

  it("sums effect amounts and sub-parts the damage formula names", () => {
    const spell: Spell = {
      mEffectAmount: [{ value: seven(100, 150, 200), __type: "SpellEffectAmount" }],
      DataValues: [{ name: "BonusPerShot", values: seven(10, 20, 30), __type: "SpellDataValue" }],
      mSpellCalculations: {
        RDamageCalc: {
          __type: "GameCalculation",
          mFormulaParts: [
            {
              __type: "SumOfSubPartsCalculationPart",
              mSubparts: [
                { __type: "EffectValueCalculationPart", mEffectIndex: 1 },
                { __type: "NamedDataValueCalculationPart", mDataValue: "BonusPerShot" },
              ],
            },
          ],
        },
      },
    };
    expect(extractBaseDamage(spell)?.slice(0, 3)).toEqual([110, 170, 230]);
  });

  it("keeps the BaseDamage data value path when there is no damage formula", () => {
    const spell: Spell = {
      DataValues: [{ name: "BaseDamage", values: seven(70, 105, 140), __type: "SpellDataValue" }],
    };
    expect(extractBaseDamage(spell)?.slice(0, 3)).toEqual([70, 105, 140]);
  });

  it("never reads shield ratios as damage ratios", () => {
    // Kai'Sa R shape: only a shield calculation
    const spell: Spell = {
      mSpellCalculations: {
        ShieldAmount: {
          __type: "GameCalculation",
          mFormulaParts: [
            { __type: "StatByCoefficientCalculationPart", mCoefficient: 1.2 },
            { __type: "StatByCoefficientCalculationPart", mCoefficient: 0.9, mStat: 2 },
          ],
        },
      },
    };
    expect(extractRatios(spell)).toEqual({ apRatio: 0, adRatio: 0, totalAdRatio: 0, hpRatio: 0 });
    expect(extractBaseDamage(spell)).toBeUndefined();
  });
});
