/**
 * An ability's flat damage by rank and its stat ratios, read from Riot's own level-up list.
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
  mSubpart?: BinCalcPart;
  mPart1?: BinCalcPart;
  mPart2?: BinCalcPart;
  mCoefficient?: number;
  mStat?: number;
  mStatFormula?: number;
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
  cooldownTime?: number[];
  cooldownTimeModeOverride?: ModeBlock<"value", number[]>;
  "{f9c2333e}"?: ModeBlock<"value", number[]>;
  /** Charge spells: how many charges, and how long one takes to come back. */
  mMaxAmmo?: number[];
  mAmmoRechargeTime?: number[];
  /** Per-mode recharge lists (Bard W: 18 s on the Rift, 10 s in Mayhem). */
  "{b08bc498}"?: ModeBlock<"value", number[]>;
  mClientData?: {
    mTooltipData?: {
      mLists?: {
        LevelUp?: {
          /** How many ranks the spell has (3 for most ultimates, 6 for Udyr). */
          levelCount?: number;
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

export type AbilityRatios = { apRatio?: number; adRatio?: number; totalAdRatio?: number; hpRatio?: number };
type RatioKey = keyof AbilityRatios;

/**
 * mStat / mStatFormula → ratio field, as scripts/spell_formula.py pins them: no
 * mStat is AP; 2 is attack damage (formula 0 total, 2 bonus); 12 is health
 * (formula 0 maximum, 2 bonus). Base AD and every other stat stay out.
 */
function ratioKey(part: BinCalcPart): RatioKey | undefined {
  const formula = part.mStatFormula ?? 0;
  switch (part.mStat ?? 0) {
    case 0: return "apRatio";
    case 2: return formula === 0 ? "totalAdRatio" : formula === 2 ? "adRatio" : undefined;
    case 12: return formula === 0 || formula === 2 ? "hpRatio" : undefined;
    default: return undefined;
  }
}

const SKIP_ROWS = new Set(["cooldown", "cost", "castrange", "ammorechargetime"]);

class Resolver {
  private values = new Map<string, number[]>();
  readonly calcs = new Map<string, BinCalculation>();
  /** While matching a calculation to a level-up row, stacks (BuffCounter parts) count as zero. */
  private zeroStacks = false;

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
      case "AbilityResourceByCoefficientCalculationPart": // a mana ratio (Ryze): no base
        return zeros();
      default:
        if (this.zeroStacks && part.__type?.startsWith("BuffCounter")) return zeros();
        throw new Unresolved(String(part.__type)); // level-scaled, products, buff counters: no guess
    }
  }

  /** A calculation's base at ranks 1-5, for matching it to a level-up row (stacks at zero). */
  matchBase(calc: BinCalculation): string | undefined {
    this.zeroStacks = true;
    try {
      return key(this.calculation(calc, 0).slice(1, 6));
    } catch (error) {
      if (error instanceof Unresolved) return undefined;
      throw error;
    } finally {
      this.zeroStacks = false;
    }
  }

  /** A DataValue by rank, or nothing when the spell has none by that name. */
  private value(name: string | undefined): number[] {
    const found = this.values.get(String(name).toLowerCase());
    return found?.length ? pad(found) : [];
  }

  /** Rank-1 value of a coefficient's subpart (Darius Q: TotalADRatio x 0.01). */
  private number(part: BinCalcPart): number {
    switch (part.__type) {
      case "NumberCalculationPart":
        return part.mNumber ?? 0;
      case "NamedDataValueCalculationPart":
        return this.base(part.mDataValue ?? "")[1];
      case "ProductOfSubPartsCalculationPart":
        if (!part.mPart1 || !part.mPart2) throw new Unresolved("product");
        return this.number(part.mPart1) * this.number(part.mPart2);
      case "SumOfSubPartsCalculationPart":
        return (part.mSubparts ?? []).reduce((sum, sub) => sum + this.number(sub), 0);
      default:
        throw new Unresolved(String(part.__type));
    }
  }

  /** Rank-1 stat ratios of a calculation, scaled by its multipliers. */
  ratios(calc: BinCalculation, scale = 1, depth = 0): AbilityRatios {
    if (depth > 6) throw new Unresolved("deep");
    const k = scale * (calc.mMultiplier ? this.number(calc.mMultiplier) : 1);
    if (calc.__type === "GameCalculationModified") {
      const inner = this.calcs.get(String(calc.mModifiedGameCalculation).toLowerCase());
      if (!inner) throw new Unresolved("modified");
      return this.ratios(inner, k, depth + 1);
    }
    if (calc.__type !== "GameCalculation") throw new Unresolved(String(calc.__type));
    const out: AbilityRatios = {};
    const walk = (part: BinCalcPart) => {
      const field = part.__type?.startsWith("StatBy") ? ratioKey(part) : undefined;
      let coefficient = 0;
      if (part.__type === "StatByCoefficientCalculationPart") coefficient = part.mCoefficient ?? 0;
      else if (part.__type === "StatByNamedDataValueCalculationPart" && field) coefficient = this.value(part.mDataValue)[1] ?? 0;
      else if (part.__type === "StatBySubPartCalculationPart" && field && part.mSubpart) coefficient = this.number(part.mSubpart);
      else if (part.__type === "SumOfSubPartsCalculationPart") (part.mSubparts ?? []).forEach(walk);
      if (field && coefficient) out[field] = (out[field] ?? 0) + coefficient * k;
    };
    (calc.mFormulaParts ?? []).forEach(walk);
    return out;
  }
}

const key = (values: number[]) => values.map((v) => round(v)).join(",");

const zeros = () => new Array<number>(RANKS).fill(0);
const pad = (row: number[]) => Array.from({ length: RANKS }, (_, i) => Number(row[Math.min(i, row.length - 1)]) || 0);
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
const round = (n: number) => Math.round(n * 1000) / 1000;

type Row = { type?: string; typeIndex?: number; nameOverride?: string; multiplier?: number };

const rowName = (row: Row) => String(row.type).replace("%d", String(row.typeIndex ?? ""));

/**
 * The first flat-damage level-up row, or null when the value can't be read:
 * `values` and `raw` are ranks 1-5 (what calculations are matched on), `ladder`
 * every rank the data carries.
 */
function damageRow(resolver: Resolver, rows: Row[]): { row: Row; values: number[]; raw: number[]; ladder: number[] } | null | undefined {
  for (const row of rows) {
    if (!row.type) continue;
    if (!isFlatDamageRow(`${row.nameOverride ?? `Spell_ListType_${row.type}`} ${row.type}`)) continue;
    if (row.multiplier === 100) continue; // shown as a percent
    let all: number[];
    try {
      all = resolver.base(rowName(row)).slice(1);
    } catch (error) {
      if (error instanceof Unresolved) return null;
      throw error;
    }
    const raw = all.slice(0, 5);
    const ladder = all.map((v) => round(v * (row.multiplier ?? 1)));
    const values = ladder.slice(0, 5);
    if (values.some((v) => v > 0)) return { row, values, raw, ladder };
  }
  return undefined;
}

/**
 * The calculation behind the ability's main number, with the scale its ratios
 * take: the calculation whose base is the damage row's value (Fiddlesticks R's
 * damage per second, not the 0.25 s tick or the 5 s total); for a hit with no
 * flat damage, the one that reads Riot's ratio row (Darius W "Total AD Ratio");
 * otherwise the one behind the first row that scales (a shield, a heal).
 */
function mainCalculation(resolver: Resolver, rows: Row[], damage: ReturnType<typeof damageRow>):
  { calc: BinCalculation; scale: number } | undefined {
  const calcs = [...resolver.calcs.values()];
  if (damage === null) return undefined;
  if (damage) {
    const multiplier = damage.row.multiplier ?? 1;
    // Several calculations can share the row's base (Pantheon Q's tap and hold,
    // Qiyana W's on-hit and cleave). Riot's row says which one it means: the one
    // that reads the row's own value, then the one its label names.
    const reads = `"mdatavalue":"${rowName(damage.row).toLowerCase()}"`;
    const label = String(damage.row.nameOverride ?? "").split("_").pop()!.toLowerCase();
    const pick = (want: string) => {
      const matches = [...resolver.calcs].filter(([, c]) => resolver.matchBase(c) === want);
      const own = matches.filter(([, c]) => JSON.stringify(c).toLowerCase().includes(reads));
      const pool = own.length ? own : matches;
      return (pool.find(([name]) => name === label) ?? pool[0])?.[1];
    };
    const hit = pick(key(damage.values));
    if (hit) return { calc: hit, scale: 1 };
    const each = multiplier !== 1 ? pick(key(damage.raw)) : undefined;
    return each ? { calc: each, scale: multiplier } : undefined;
  }
  for (const row of rows) {
    if (!row.type || !words(`${row.nameOverride ?? ""} ${row.type}`).some((w) => w === "ratio" || w === "scalar")) continue;
    const calc = calcs.find((c) => {
      const text = JSON.stringify(c);
      return text.includes(`"mDataValue":"${row.type}"`) && text.includes('"StatBy');
    });
    if (calc) return { calc, scale: 1 };
  }
  for (const row of rows) {
    if (!row.type || SKIP_ROWS.has(rowName(row).toLowerCase())) continue;
    // A row shown as a percent (Illaoi E's echo, Udyr E's move speed) scales in
    // percent per stat point, which is not an amount-per-stat ratio.
    if (row.multiplier === 100) continue;
    const own = resolver.calcs.get(rowName(row).toLowerCase());
    if (own) return { calc: own, scale: 1 };
    let raw: number[];
    try {
      raw = resolver.base(rowName(row)).slice(1, 6);
    } catch (error) {
      if (error instanceof Unresolved) continue;
      throw error;
    }
    if (!raw.some((v) => v)) continue;
    const want = key(raw);
    const calc = calcs.find((c) => resolver.matchBase(c) === want && JSON.stringify(c).includes('"StatBy'));
    if (calc) return { calc, scale: 1 };
  }
  return undefined;
}

/**
 * A slot's spell object in a champion bin, by the record's spell name
 * ("BrandQAbility/BrandQ"). The name can differ from the object's path in letter
 * case (Naafiri's R slot is "NaafiriWAbility/Naafiriw"): the exact path wins.
 */
export function spellObject<T>(bin: Record<string, T>, spellName: string): T | undefined {
  const exact = `/Spells/${spellName}`;
  const loose = exact.toLowerCase();
  let fallback: T | undefined;
  for (const [path, value] of Object.entries(bin)) {
    if (path.endsWith(exact)) return value;
    if (fallback === undefined && path.toLowerCase().endsWith(loose)) fallback = value;
  }
  return fallback;
}

/**
 * A spell's cooldown list as ARAM: Mayhem plays it: the mode's own list when the
 * spell has one (26.23: 32 spells, Ashe W 18/17/16/15/14 where the Rift has
 * 18/14.5/11/7.5/4; Garen W, K'Sante W and Thresh W match Riot's 26.20 notes),
 * else the Rift's. The bins print the override field as the hash {f9c2333e}.
 *
 * A charge spell (more than one charge) is held back by its recharge time, not
 * by cooldownTime, which there is only the lock between two casts (26.23: Ashe E
 * 5 s against a charge every 90-50 s, Jhin E 2 s against 24-14 s). Its list is the
 * longer of the two at each rank, so LeBlanc R (45/35/25 s, charges back after
 * 5 s) keeps its own cooldown. The recharge list has its own mode overrides
 * (printed as {b08bc498}; Bard W 18 s on the Rift, 10 s in Mayhem).
 */
export function mayhemCooldown(spell: BinSpell | undefined): number[] | undefined {
  const cooldown = castCooldown(spell);
  const recharge = mayhemList(spell?.["{b08bc498}"]) ?? spell?.mAmmoRechargeTime;
  if (!recharge?.length || !(spell?.mMaxAmmo ?? []).some((charges) => charges > 1)) return cooldown;
  const ranks = Math.max(recharge.length, cooldown?.length ?? 0);
  return Array.from({ length: ranks }, (_, i) => Math.max(cooldown?.[i] ?? 0, recharge[i] ?? 0));
}

function castCooldown(spell: BinSpell | undefined): number[] | undefined {
  return mayhemList(spell?.cooldownTimeModeOverride) ?? mayhemList(spell?.["{f9c2333e}"]) ?? spell?.cooldownTime;
}

function mayhemList(overrides: ModeBlock<"value", number[]> | undefined): number[] | undefined {
  for (const [mode, block] of Object.entries(overrides ?? {})) {
    if (MAYHEM.has(mode) && block?.value?.length) return block.value;
  }
  return undefined;
}

export type LevelUpNumbers = { baseDamage?: number[]; ratios: AbilityRatios };

/**
 * Flat damage for each rank the spell really has (Riot's levelCount: 3 for most
 * ultimates, so the last entry is the final rank; five when the list doesn't
 * say) and the rank-1 stat ratios of the same calculation. A number Riot's
 * level-up list doesn't give, or that can't be read without guessing, is left out.
 */
export function levelUpNumbers(spell: BinSpell | undefined): LevelUpNumbers {
  const levelUp = spell?.mClientData?.mTooltipData?.mLists?.LevelUp;
  const rows: Row[] = levelUp?.Elements ?? [];
  if (!spell) return { ratios: {} };
  const ranks = Math.min(Math.max(Math.trunc(levelUp?.levelCount ?? 5), 1), 6);
  const resolver = new Resolver(spell);
  const damage = damageRow(resolver, rows);
  const main = mainCalculation(resolver, rows, damage);
  let ratios: AbilityRatios = {};
  if (main) {
    try {
      ratios = Object.fromEntries(Object.entries(resolver.ratios(main.calc, main.scale))
        .map(([field, v]) => [field, round(v)]).filter(([, v]) => v)) as AbilityRatios;
    } catch (error) {
      if (!(error instanceof Unresolved)) throw error;
    }
  }
  return { ...(damage ? { baseDamage: damage.ladder.slice(0, ranks) } : {}), ratios };
}

export function levelUpDamage(spell: BinSpell | undefined): number[] | undefined {
  return levelUpNumbers(spell).baseDamage;
}
