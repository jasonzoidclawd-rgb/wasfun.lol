/**
 * An ability's flat damage by rank, read from Riot's own level-up list.
 *
 * The in-game tooltip ends with a "level up" list that names what each rank
 * raises (`Spell_ListType_Damage`, `Spell_ListType_DamagePerSecond`, ...) and
 * which DataValue or calculation holds it. The first row that is flat damage
 * is the ability's damage. Anything else (shields, heals, durations, percent
 * damage, ratios, legacy mEffectAmount rows the tooltip never reads) is not a
 * damage number, so an ability without such a row has no baseDamage: a missing
 * number, never a wrong one. Values are ARAM: Mayhem's (the Kiwi override wins),
 * the same numbers the champion page's tooltip shows (scripts/game_tooltips.py).
 */

export interface BinCalcPart {
  __type?: string;
  mDataValue?: string;
  mNumber?: number;
  mEffectIndex?: number;
  mSubparts?: BinCalcPart[];
}

export interface BinCalculation {
  __type?: string;
  mFormulaParts?: BinCalcPart[];
  mMultiplier?: BinCalcPart;
  mModifiedGameCalculation?: string;
}

interface BinDataValue {
  name?: string;
  values?: number[];
}

type ModeBlock<K extends string, V> = Record<string, Partial<Record<K, V>> | undefined>;

export interface BinSpell {
  DataValues?: BinDataValue[];
  DataValuesModeOverride?: ModeBlock<"SpellDataValues", BinDataValue[]>;
  mSpellCalculations?: Record<string, BinCalculation>;
  SpellCalculationsModeOverride?: ModeBlock<"Calculations", Record<string, BinCalculation>>;
  "{66185ec4}"?: ModeBlock<"Calculations", Record<string, BinCalculation>>;
  mEffectAmount?: Array<{ value?: number[] }>;
  mClientData?: {
    mTooltipData?: {
      mLists?: {
        LevelUp?: {
          Elements?: Array<{ type?: string; typeIndex?: number; nameOverride?: string; multiplier?: number }>;
        };
      };
    };
  };
}

/** ARAM: Mayhem's mode key, by name and by hash (scripts/spell_formula.py ARAM_MAYHEM_MODE_KEY). */
const MAYHEM = new Set(["Kiwi", "{bffdf499}"]);

/** Words that make a damage-named row something other than flat damage. */
const NOT_FLAT = new Set([
  "percent", "pct", "health", "hp", "reduction", "reduced", "monster", "monsters", "minion", "ratio",
  "scalar", "amp", "increase", "conversion", "echo", "reflection", "restored", "cap", "critical",
  "heal", "healing", "radius", "nonchampion", "mult", "multiplier",
]);

const RANKS = 7; // DataValues hold one entry per rank, index 0 unused

class Unresolved extends Error {}

function words(label: string): string[] {
  return (label.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? []).map((w) => w.toLowerCase());
}

/** True when a level-up row names flat damage: "damage" and none of NOT_FLAT ("attack damage" is the stat). */
export function isFlatDamageRow(label: string): boolean {
  if (!/damage/i.test(label)) return false;
  const w = words(label);
  if (w.some((x) => NOT_FLAT.has(x))) return false;
  return !w.some((x, i) => x === "attack" && w[i + 1] === "damage");
}

class Resolver {
  private values = new Map<string, number[]>();
  private calcs = new Map<string, BinCalculation>();

  constructor(private spell: BinSpell) {
    for (const dv of spell.DataValues ?? []) if (dv.name) this.values.set(dv.name.toLowerCase(), dv.values ?? []);
    for (const [mode, block] of Object.entries(spell.DataValuesModeOverride ?? {})) {
      if (!MAYHEM.has(mode)) continue;
      for (const dv of block?.SpellDataValues ?? []) if (dv.name) this.values.set(dv.name.toLowerCase(), dv.values ?? []);
    }
    for (const [name, calc] of Object.entries(spell.mSpellCalculations ?? {})) this.calcs.set(name.toLowerCase(), calc);
    for (const overrides of [spell.SpellCalculationsModeOverride, spell["{66185ec4}"]]) {
      for (const [mode, block] of Object.entries(overrides ?? {})) {
        if (!MAYHEM.has(mode)) continue;
        for (const [name, calc] of Object.entries(block?.Calculations ?? {})) this.calcs.set(name.toLowerCase(), calc);
      }
    }
  }

  /** Per-rank base of a DataValue or calculation; stat ratios add nothing to the base. */
  base(name: string, depth = 0): number[] {
    if (depth > 6) throw new Unresolved(name);
    const effect = /^effect(\d+)amount$/i.exec(name);
    if (effect) {
      const row = this.spell.mEffectAmount?.[Number(effect[1]) - 1]?.value;
      if (!row?.length) throw new Unresolved(name);
      return pad(row);
    }
    const calc = this.calcs.get(name.toLowerCase());
    if (calc) return this.calculation(calc, depth + 1);
    const values = this.values.get(name.toLowerCase());
    if (values) return values.length ? pad(values) : zeros();
    throw new Unresolved(name);
  }

  private calculation(calc: BinCalculation, depth: number): number[] {
    let out: number[];
    if (calc.__type === "GameCalculation") {
      out = zeros();
      for (const part of calc.mFormulaParts ?? []) out = add(out, this.part(part, depth));
    } else if (calc.__type === "GameCalculationModified" && calc.mModifiedGameCalculation) {
      out = this.base(calc.mModifiedGameCalculation, depth + 1);
    } else {
      throw new Unresolved(String(calc.__type)); // a conditional or unknown shape: no guess
    }
    if (!calc.mMultiplier) return out;
    const multiplier = this.part(calc.mMultiplier, depth);
    return out.map((v, i) => v * multiplier[i]);
  }

  private part(part: BinCalcPart, depth: number): number[] {
    switch (part.__type) {
      case "NamedDataValueCalculationPart":
        return this.base(part.mDataValue ?? "", depth + 1);
      case "NumberCalculationPart":
        return zeros().map(() => part.mNumber ?? 0);
      case "EffectValueCalculationPart":
        return this.base(`Effect${part.mEffectIndex ?? 1}Amount`, depth + 1);
      case "SumOfSubPartsCalculationPart":
        return (part.mSubparts ?? []).reduce((sum, sub) => add(sum, this.part(sub, depth + 1)), zeros());
      case "StatByCoefficientCalculationPart":
      case "StatByNamedDataValueCalculationPart":
      case "StatBySubPartCalculationPart":
        return zeros();
      default:
        throw new Unresolved(String(part.__type)); // level-scaled, products, buff counters: no guess
    }
  }
}

const zeros = () => new Array<number>(RANKS).fill(0);
const pad = (row: number[]) => Array.from({ length: RANKS }, (_, i) => Number(row[Math.min(i, row.length - 1)]) || 0);
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Flat damage for ranks 1-5 (the feed's five-entry convention; the champion page
 * trims an ultimate to its real ranks), or undefined when Riot's level-up list
 * names no flat damage or its value cannot be read without guessing.
 */
export function levelUpDamage(spell: BinSpell | undefined): number[] | undefined {
  const rows = spell?.mClientData?.mTooltipData?.mLists?.LevelUp?.Elements ?? [];
  const resolver = spell ? new Resolver(spell) : null;
  for (const row of rows) {
    if (!row.type || !resolver) continue;
    const label = `${row.nameOverride ?? `Spell_ListType_${row.type}`} ${row.type}`;
    if (!isFlatDamageRow(label)) continue;
    if (row.multiplier === 100) continue; // shown as a percent
    const name = row.type.replace("%d", String(row.typeIndex ?? ""));
    let ranks: number[];
    try {
      ranks = resolver.base(name);
    } catch (error) {
      if (error instanceof Unresolved) return undefined;
      throw error;
    }
    const values = ranks.slice(1, 6).map((v) => round(v * (row.multiplier ?? 1)));
    if (values.some((v) => v > 0)) return values;
  }
  return undefined;
}
