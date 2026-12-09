import { formatDecimal } from "@/lib/i18n/format-decimal";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Per-champion ARAM: Mayhem balance (scripts/scrape_mode_balance.py): the
 * ARAM modifier table with Mayhem's own override layer on top, and the
 * ability changes Mayhem makes. Game balance, not statistics.
 */
export const BALANCE_KEYS = [
  "dmg_dealt",
  "dmg_taken",
  "healing",
  "shielding",
  "tenacity",
  "ability_haste",
  "total_as",
  "energyregen_mod",
] as const;
export type BalanceKey = (typeof BALANCE_KEYS)[number];

export interface BalanceAbilityChange {
  /** "I" (passive), Q/W/E/R, an ability's English name, or "General". */
  ref: string;
  changes: { text: string; depth: number }[];
}

export interface ChampionModeBalance {
  aram: Partial<Record<BalanceKey, number>>;
  mayhem: Partial<Record<BalanceKey, number>>;
  overridden: BalanceKey[];
  abilities: BalanceAbilityChange[];
  /**
   * Keys left out because the wiki and Riot's patch notes disagree, or Riot never stated the Mayhem
   * value (scripts/scrape_mode_balance.py crosscheck_riot). Shown as a gap, never as a number.
   */
  masked: BalanceKey[];
}

export interface ModeBalanceFile {
  fetched_at: string;
  source: { name: string; license: string };
  champions: Record<string, ChampionModeBalance>;
}

let cached: ModeBalanceFile | null | undefined;

export function loadModeBalance(): ModeBalanceFile | null {
  if (cached !== undefined) return cached;
  try {
    cached = JSON.parse(
      readFileSync(path.join(process.cwd(), "public", "data", "champion-mode-balance.json"), "utf-8"),
    ) as ModeBalanceFile;
  } catch {
    cached = null;
  }
  return cached;
}

const FLAT: ReadonlySet<BalanceKey> = new Set(["ability_haste"]);
/** Keys where a larger number hurts the champion. */
const INVERTED: ReadonlySet<BalanceKey> = new Set(["dmg_taken"]);

export interface BalanceRow {
  key: BalanceKey;
  /** Signed change in Mayhem: percent for multipliers, points for ability haste. */
  delta: number;
  /** ARAM's value when Mayhem overrides it, as the same signed change. */
  aramDelta: number | null;
  tone: "buff" | "nerf" | "neutral";
  unit: "%" | "";
}

const toDelta = (key: BalanceKey, value: number) =>
  FLAT.has(key) ? value : Math.round((value - 1) * 1000) / 10;

/** Mayhem's effective modifiers, in display order, with the ARAM value each override replaced. */
export function balanceRows(entry: ChampionModeBalance): BalanceRow[] {
  const rows: BalanceRow[] = [];
  for (const key of BALANCE_KEYS) {
    const value = entry.mayhem[key];
    if (value === undefined || entry.masked?.includes(key)) continue;
    const delta = toDelta(key, value);
    const aram = entry.aram[key];
    const overridden = entry.overridden.includes(key);
    const aramDelta = overridden ? toDelta(key, aram ?? (FLAT.has(key) ? 0 : 1)) : null;
    if (delta === 0 && (aramDelta === null || aramDelta === 0)) continue;
    const better = INVERTED.has(key) ? delta < 0 : delta > 0;
    rows.push({
      key,
      delta,
      aramDelta: aramDelta !== null && aramDelta !== delta ? aramDelta : null,
      tone: delta === 0 ? "neutral" : better ? "buff" : "nerf",
      unit: FLAT.has(key) ? "" : "%",
    });
  }
  return rows;
}

/** "+5%", "−15", "0%": a true minus sign, no decimals unless needed. */
export function formatDelta(delta: number, unit: "%" | "", locale: string): string {
  const abs = Math.abs(delta);
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  return `${sign}${Number.isInteger(abs) ? abs : formatDecimal(abs, 1, locale)}${unit}`;
}

const KEY_REFS: Record<string, string> = { I: "passive", P: "passive", Q: "Q", W: "W", E: "E", R: "R" };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * The ability key a wiki change names: "I"/Q/W/E/R directly, or by matching
 * the English ability name, either half of a two-form name included ("Sonic
 * Wave / Resonating Strike"). Null for "General" and for casts the kit does
 * not name (Karma's Soulflare).
 */
export function abilityKeyFor(ref: string, abilities: { key: string; name: string }[]): string | null {
  if (KEY_REFS[ref]) return KEY_REFS[ref];
  const wanted = norm(ref);
  if (!wanted) return null;
  return abilities.find((a) => a.name.split(" / ").some((part) => norm(part) === wanted))?.key ?? null;
}

/** Mayhem's ability changes keyed by ability key ("passive", Q/W/E/R); unnamed casts are left out. */
export function abilityChangesByKey(
  balance: ChampionModeBalance | null,
  abilities: { key: string; name: string }[],
): Record<string, BalanceAbilityChange["changes"]> {
  const out: Record<string, BalanceAbilityChange["changes"]> = {};
  for (const change of balance?.abilities ?? []) {
    const key = abilityKeyFor(change.ref, abilities);
    if (key) out[key] = [...(out[key] ?? []), ...change.changes];
  }
  return out;
}
