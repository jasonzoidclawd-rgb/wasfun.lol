/**
 * Pure readers for CommunityDragon champion .bin.json spell records, shared by
 * scripts/scrape_ability_stats.ts and its tests (no network here).
 */

export interface SpellCalcPart {
  __type: string;
  mCoefficient?: number;
  mStatIndex?: number;
  mDataValue?: string;
  mStat?: number | string;
  /** EffectValueCalculationPart: 1-based index into mEffectAmount */
  mEffectIndex?: number;
  /** SumOfSubPartsCalculationPart */
  mSubparts?: SpellCalcPart[];
}

export interface SpellDataValue {
  name: string;
  values: number[];
  __type: string;
}

export interface SpellData {
  ObjectName?: string;
  mSpell?: {
    mSpellTags?: string[];
    mEffectAmount?: Array<{ value?: number[]; __type: string }>;
    DataValues?: SpellDataValue[];
    mSpellCalculations?: Record<
      string,
      { mFormulaParts?: SpellCalcPart[]; __type: string }
    >;
    mCoefficient?: number;
    mCoefficient2?: number;
    cooldownTime?: number[];
    mana?: number[];
    castRange?: number[];
    castRangeDisplayOverride?: number[];
    castRadius?: number[];
    missileSpeed?: number;
    mLineWidth?: number;
  };
}

type Spell = NonNullable<SpellData["mSpell"]>;

export function dedup(arr: number[]): number[] {
  // Remove trailing duplicates of last value and leading duplicates of first
  // Return values for ranks 1-5 (indices 1-5 in 7-element arrays)
  if (arr.length >= 7) return arr.slice(1, 6);
  if (arr.length >= 5) return arr.slice(0, 5);
  return arr;
}

export function uniqueCosts(arr: number[]): number[] {
  const vals = dedup(arr);
  // If all same, return single value
  if (vals.every((v) => v === vals[0])) return [vals[0]];
  return vals;
}

export function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

const DAMAGE_CALC = (k: string) =>
  /total.*damage|damage.*calc|^damage$/i.test(k) || k === "TotalDamage" || k.endsWith("DamageCalc");

const NOT_DAMAGE = /shield|heal/i;

/** The spell's damage calculation, by name only: the source of its base damage values. */
export function damageCalcKey(spell: Spell): string | undefined {
  const keys = Object.keys(spell.mSpellCalculations ?? {});
  return keys.find(DAMAGE_CALC) ?? keys.find((k) => /damage/i.test(k) && !NOT_DAMAGE.test(k));
}

/**
 * The calculation the ratios are read from: the damage one, else the first one
 * that is not a shield or heal formula (taking the first outright made Kai'Sa
 * R's shield ratios read as damage ratios).
 */
function ratioCalcKey(spell: Spell): string | undefined {
  const keys = Object.keys(spell.mSpellCalculations ?? {});
  return damageCalcKey(spell) ?? keys.find((k) => !NOT_DAMAGE.test(k));
}

function addInto(sum: number[] | undefined, values: number[]): number[] {
  if (!sum) return [...values];
  return values.map((v, i) => v + (sum[i] ?? 0));
}

/** Flat (non-ratio) values of a formula: named data values, effect amounts and sums of them. */
function flatValues(parts: SpellCalcPart[], spell: Spell): number[] | undefined {
  const dv = new Map((spell.DataValues ?? []).filter((d) => d.values).map((d) => [d.name, d.values]));
  let sum: number[] | undefined;
  for (const part of parts) {
    if (part.__type === "NamedDataValueCalculationPart" && part.mDataValue) {
      const values = dv.get(part.mDataValue);
      if (values) sum = addInto(sum, values);
    } else if (part.__type === "EffectValueCalculationPart" && part.mEffectIndex) {
      const values = spell.mEffectAmount?.[part.mEffectIndex - 1]?.value;
      if (values) sum = addInto(sum, values);
    } else if (part.__type === "SumOfSubPartsCalculationPart" && part.mSubparts) {
      const sub = flatValues(part.mSubparts, spell);
      if (sub) sum = addInto(sum, sub);
    }
  }
  return sum;
}

export function extractBaseDamage(spell: SpellData["mSpell"]): number[] | undefined {
  if (!spell) return undefined;

  // The damage formula names its own base values (Lux R: TotalDamage = Damage + 1.2 AP).
  const key = damageCalcKey(spell);
  const formula = key ? spell.mSpellCalculations?.[key]?.mFormulaParts : undefined;
  const fromFormula = formula ? flatValues(formula, spell) : undefined;
  if (fromFormula && fromFormula.some((v) => v > 0)) return dedup(fromFormula);

  // Look in DataValues for BaseDamage / SpellBaseDamage
  const dv = (spell.DataValues ?? []).find((d) =>
    /base.*damage|spell.*base.*damage/i.test(d.name),
  );
  if (dv?.values) return dedup(dv.values);

  // Fallback: first mEffectAmount with values
  const eff = (spell.mEffectAmount ?? []).find(
    (e) => e.value && e.value.some((v) => v > 0),
  );
  if (eff?.value) return dedup(eff.value);

  return undefined;
}

export function extractRatios(
  spell: SpellData["mSpell"],
): { apRatio: number; adRatio: number; totalAdRatio: number; hpRatio: number } {
  let apRatio = 0;
  let adRatio = 0;
  let totalAdRatio = 0;
  let hpRatio = 0;

  if (!spell) return { apRatio, adRatio, totalAdRatio, hpRatio };

  const calcs = spell.mSpellCalculations ?? {};
  // Look for the primary damage calculation (TotalDamage, EDamageCalc, etc)
  const key = ratioCalcKey(spell);

  if (key) {
    const calc = calcs[key];
    const parts = calc.mFormulaParts ?? [];
    const dvMap = new Map(
      (spell.DataValues ?? [])
        .filter((d) => d.values)
        .map((d) => [d.name, d.values]),
    );

    for (const part of parts) {
      if (part.__type === "StatByCoefficientCalculationPart") {
        // mStat enum: undefined/0 = AP, 1 = bonus AD, 2 = total AD, 9 = crit
        const stat = part.mStat ?? part.mStatIndex;
        if (stat === undefined || stat === 0) {
          apRatio += part.mCoefficient ?? 0;
        } else if (stat === 1) {
          // Bonus AD
          adRatio += part.mCoefficient ?? 0;
        } else if (stat === 2) {
          // Total AD
          totalAdRatio += part.mCoefficient ?? 0;
        }
        // stat 9 = crit damage, skip
      } else if (part.__type === "StatByNamedDataValueCalculationPart") {
        // Ratio stored in DataValues
        const dvName = part.mDataValue ?? "";
        const vals = dvMap.get(dvName);
        const ratio = vals ? vals[1] ?? vals[0] : 0;
        const nameLower = dvName.toLowerCase();
        if (nameLower.includes("ap")) {
          apRatio += ratio;
        } else if (nameLower.includes("totalad")) {
          totalAdRatio += ratio;
        } else if (
          nameLower.includes("ad") ||
          nameLower.includes("bonusad")
        ) {
          adRatio += ratio;
        } else if (nameLower.includes("hp") || nameLower.includes("health")) {
          hpRatio += ratio;
        }
      }
    }
  }

  // Fallback: top-level mCoefficient is AP ratio — but ONLY if the spell
  // has a damage calculation or base damage (otherwise it's often a slow/buff multiplier)
  const hasDamageCalc = Object.keys(calcs).some(k => /damage/i.test(k));
  const hasBaseDamage = (spell.DataValues ?? []).some(d => /base.*damage|spell.*base/i.test(d.name));
  const hasEffectDamage = (spell.mEffectAmount ?? []).some(e => e.value && e.value.some(v => v > 0));
  if (apRatio === 0 && adRatio === 0 && totalAdRatio === 0 && spell.mCoefficient &&
      (hasDamageCalc || hasBaseDamage || hasEffectDamage)) {
    apRatio = spell.mCoefficient;
  }

  return {
    apRatio: round(apRatio),
    adRatio: round(adRatio),
    totalAdRatio: round(totalAdRatio),
    hpRatio: round(hpRatio),
  };
}
