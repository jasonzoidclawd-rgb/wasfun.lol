import { readFileSync } from "node:fs";
import path from "node:path";
import { itemTooltip, type TooltipPart, type TooltipValue } from "@/lib/game-tooltips/data";
import { itemClass, mayhemCatalog, type ItemsFile } from "@/lib/items/catalog";
import type { Item } from "@/lib/types";

/**
 * What one Weapon of Destiny upgrade adds to each item.
 *
 * Riot's numbers (public/data/weapon-of-destiny.json, scripts/weapon_of_destiny.py):
 * each takedown is worth `goldValue` gold (200), and `upgrades` says how much of
 * a stat `baselineGold` (1000) buys (UpgradeAD 30 = 30 AD per 1000 gold).
 *
 * The rule that splits the gold, from the LoL Wiki, not from the game files:
 * the 200 gold is "shared equally among" the item's upgradeable stats, the
 * eighteen stats the augment has an Upgrade value for. Stats outside that list
 * (tenacity, base health/mana regen, flat move speed) do not grow and take no
 * share. Creator videos' in-game item panels fit this split at a whole number
 * of upgrades on three items (Blade of the Ruined King, Endless Hunger,
 * Dawncore: weapon-of-destiny.test.ts) and fit neither item's 22xxxx copy.
 *
 * Only the item's set of stats matters, not their amounts: a stat this file
 * does not know makes the whole row a gap (the gold could be split one way
 * more), never a guess.
 */

/** Riot's item stat field (the slot name in the item's stat lines) → its Upgrade value and whether it is a percent. */
export const UPGRADE_OF_STAT: Record<string, { key: string; percent: boolean }> = {
  FlatPhysicalDamageMod: { key: "UpgradeAD", percent: false },
  FlatMagicDamageMod: { key: "UpgradeAP", percent: false },
  AbilityHasteMod: { key: "UpgradeAH", percent: false },
  PercentAttackSpeedMod: { key: "UpgradeAS", percent: true },
  FlatArmorMod: { key: "UpgradeAR", percent: false },
  FlatSpellBlockMod: { key: "UpgradeMR", percent: false },
  FlatCritChanceMod: { key: "UpgradeCritChance", percent: true },
  FlatCritDamageMod: { key: "UpgradeCritDamage", percent: true },
  PhysicalLethality: { key: "UpgradeArmorPenFlat", percent: false },
  FlatMagicPenetrationMod: { key: "UpgradeMagicPenFlat", percent: false },
  PercentArmorPenetrationMod: { key: "UpgradeArmorPenPercent", percent: true },
  PercentMagicPenetrationMod: { key: "UpgradeMagicPenPercent", percent: true },
  PercentLifeStealMod: { key: "UpgradeLifesteal", percent: true },
  PercentOmnivampMod: { key: "UpgradeOmnivamp", percent: true },
  PercentMovementSpeedMod: { key: "UpgradeMSPercent", percent: true },
  PercentHealingAmountMod: { key: "UpgradeHSPower", percent: true },
  FlatHPPoolMod: { key: "UpgradeHealth", percent: false },
  FlatMPPoolMod: { key: "UpgradeMana", percent: false },
};

/** Item stats the wiki's list leaves out: they stay as they are and take no share of the gold. */
export const NOT_UPGRADED = new Set(["PercentTenacityItemMod", "PercentBaseHPRegenMod", "PercentBaseMPRegenMod", "FlatMovementSpeedMod"]);

export type WodConstants = {
  patch: string | null;
  gameVersion?: string | null;
  goldValue?: number;
  baselineGold?: number;
  upgrades?: Record<string, number>;
  gap?: string;
};

export function readWodConstants(): WodConstants | null {
  try {
    // literal path for the file tracer
    return JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "weapon-of-destiny.json"), "utf-8"));
  } catch {
    return null;
  }
}

/** One stat line of an item, as Riot writes it (label, icon and value in the page's language). */
type Line = { parts: TooltipPart[]; value: TooltipValue | null };

/** An item's stat lines, split at Riot's `<br>`. */
export function statLines(stats: TooltipPart[]): Line[] {
  const lines: Line[] = [{ parts: [], value: null }];
  for (const part of stats) {
    if (typeof part !== "string") {
      const line = lines[lines.length - 1];
      line.parts.push(part);
      line.value ??= part;
      continue;
    }
    const pieces = part.split(/<br\s*\/?>/i);
    pieces.forEach((piece, i) => {
      if (i > 0) lines.push({ parts: [], value: null });
      if (piece) lines[lines.length - 1].parts.push(piece);
    });
  }
  return lines.filter((l) => l.parts.length);
}

export type WodRow =
  | {
      /** Riot's stat lines with each value replaced by what one upgrade adds. */
      gains: TooltipPart[];
      /** Riot's lines for the stats that stay as they are. */
      fixed: TooltipPart[];
      shares: number;
    }
  | { gap: string[] };

const joinLines = (lines: Line[]) => lines.flatMap((l, i) => (i ? ["<br>", ...l.parts] : l.parts));

/** What one upgrade adds to an item with these stat lines; a gap when a stat is not known. */
export function upgradeRow(stats: TooltipPart[] | undefined, wod: WodConstants): WodRow {
  const { goldValue, baselineGold, upgrades } = wod;
  if (!stats?.length) return { gap: ["no stat lines"] };
  if (!goldValue || !baselineGold || !upgrades) return { gap: [wod.gap ?? "no constants"] };
  const lines = statLines(stats);
  const unknown = lines.flatMap((l) => {
    const n = l.value?.n;
    if (!n) return l.value ? ["unnamed value"] : [];
    if (NOT_UPGRADED.has(n)) return [];
    const up = UPGRADE_OF_STAT[n];
    return up && upgrades[up.key] ? [] : [n];
  });
  if (unknown.length) return { gap: unknown };
  const grows = lines.filter((l) => l.value?.n && UPGRADE_OF_STAT[l.value.n]);
  if (!grows.length) return { gap: ["no upgradeable stat"] };
  const share = goldValue / grows.length;
  const gains = grows.map((l) => {
    const up = UPGRADE_OF_STAT[l.value!.n!];
    // rounded to 1e-9 only to drop float noise (0.2 × 100 = 20.000000000000004)
    const amount = Math.round((share / baselineGold) * upgrades[up.key] * (up.percent ? 100 : 1) * 1e9) / 1e9;
    return { parts: l.parts.map((p) => (p === l.value ? { n: l.value.n, b: [amount] } : p)), value: null };
  });
  const fixed = lines.filter((l) => l.value?.n && NOT_UPGRADED.has(l.value.n));
  return { gains: joinLines(gains), fixed: joinLines(fixed), shares: grows.length };
}

/** The gain numbers of a row, by Riot stat field (for tests and checks). */
export function gainsByStat(row: WodRow): Record<string, number> {
  if ("gap" in row) return {};
  return Object.fromEntries(
    row.gains.flatMap((p) => (typeof p !== "string" && p.n && p.b ? [[p.n, p.b[0]] as const] : [])),
  );
}

/** Not legendary, but the wiki names them eligible; the Golden Spatula is named not eligible. */
const ALSO_ELIGIBLE = new Set(["ultra hydra", "void immolation", "wooglet's witchcap"]);
const NOT_ELIGIBLE = new Set(["the golden spatula", "golden spatula"]);

export type WodItem = {
  /** The row whose stat lines are read (a Mayhem-exclusive item has none of its own); null when none is found. */
  id: number | null;
  name: string;
  /** Mayhem-exclusive item whose stat row could not be told apart: listed as a gap. */
  ambiguous?: boolean;
};

/**
 * The items Weapon of Destiny can bind in Mayhem: the catalog's legendary items
 * and the Mayhem-exclusive ones, plus the three non-legendary items the wiki
 * names. Base rows only: a 22xxxx copy of a base item is another mode's
 * (src/lib/items/catalog.ts), and of the 22xxxx rows with no base item only
 * those three show up in Mayhem games (the build feed has recorded none of
 * the others: Goredrinker, Prowler's Claw, Liandry's Anguish... are Arena's).
 * A Mayhem-exclusive item carries no id: its stat row is the same-named base
 * row, else the one row with its price, else the one stat set all same-named
 * rows agree on (`statKey`); otherwise the row is a gap.
 */
export function wodItems(
  data: { mayhemExclusive: Item[]; items: Item[] },
  catalog: { exclusive: Item[]; items: Item[] },
  statKey: (id: number) => string | null,
  isLegendary: (item: Item) => boolean,
): WodItem[] {
  const out: WodItem[] = [];
  const base = (i: Item) => i.id != null && i.id < 100_000;
  const eligible = (item: Item) => {
    const key = item.name.toLowerCase();
    if (NOT_ELIGIBLE.has(key)) return false;
    if (ALSO_ELIGIBLE.has(key)) return true;
    return isLegendary(item) && (item.id == null || base(item));
  };
  for (const item of catalog.items) if (item.id != null && eligible(item)) out.push({ id: item.id, name: item.name });
  for (const item of catalog.exclusive) {
    if (!eligible(item)) continue;
    const key = item.name.toLowerCase();
    const same = data.items.filter((i) => i.id != null && i.name.toLowerCase() === key && statKey(i.id) != null);
    const bases = same.filter(base);
    const priced = same.filter((i) => i.cost === item.cost);
    const keys = new Set(same.map((i) => statKey(i.id!)));
    const pick = bases.length === 1 ? bases[0] : priced.length === 1 ? priced[0] : keys.size === 1 ? same[0] : null;
    if (pick) out.push({ id: pick.id!, name: item.name });
    else out.push({ id: same[0]?.id ?? null, name: item.name, ambiguous: same.length > 0 });
  }
  return out;
}

/**
 * An item's stat lines: Riot's stat section, or, when Riot's description has
 * none (Runaan's Hurricane opens with a "Must be Ranged" rule), the lines of
 * its text whose value is a stat field this file knows.
 */
export function itemStatParts(tooltip: { stats?: TooltipPart[]; text?: TooltipPart[] } | null | undefined): TooltipPart[] | undefined {
  if (tooltip?.stats?.length) return tooltip.stats;
  if (!tooltip?.text?.length) return undefined;
  const lines = statLines(tooltip.text).filter((l) => l.value?.n && (UPGRADE_OF_STAT[l.value.n] || NOT_UPGRADED.has(l.value.n)));
  return lines.length ? joinLines(lines) : undefined;
}

/** The upgradeable stats of a stat list, sorted and joined: equal keys get equal upgrades. */
export function statSetKey(stats: TooltipPart[] | undefined): string | null {
  if (!stats?.length) return null;
  return statLines(stats)
    .map((l) => l.value?.n ?? "")
    .filter((n) => n && !NOT_UPGRADED.has(n))
    .sort()
    .join("+");
}

/**
 * Rows an in-game Weapon of Destiny item panel has confirmed (creator videos, a third
 * party's game, read frame by frame 2026-12-09; weapon-of-destiny.test.ts), with the
 * per-upgrade gains the panel fitted. A row shows as checked only while today's numbers
 * still equal these, so a patch that moves a value drops the mark instead of keeping it.
 */
export const PANEL_CHECKED: Record<string, Record<string, number>> = {
  // fytzjy 5Qd3jJl9jIc 0:48: 42 AD / 27.67% AS / 11.67% life steal at one upgrade
  "3153": { FlatPhysicalDamageMod: 2, PercentAttackSpeedMod: 8 / 3, PercentLifeStealMod: 5 / 3 },
  // fytzjy jI7uj-6Isec 0:31: 173 AD / 95% omnivamp (tenacity still 20%) = 36 upgrades
  "2517": { FlatPhysicalDamageMod: 3, PercentOmnivampMod: 2.5 },
  // fytzjy jI7uj-6Isec 1:14 and 5Qd3jJl9jIc 1:12: 150 AP / 58% and 290 AP / 114% = 21 and 49 upgrades
  "6621": { FlatMagicDamageMod: 5, PercentHealingAmountMod: 2 },
};

/** Does this row still give the gains an in-game panel confirmed? */
export function panelChecked(id: string, row: WodRow): boolean {
  const seen = PANEL_CHECKED[id];
  if (!seen || "gap" in row) return false;
  const now = gainsByStat(row);
  const keys = Object.keys(seen);
  return keys.length === Object.keys(now).length && keys.every((k) => now[k] != null && Math.abs(now[k] - seen[k]) < 1e-6);
}

/** Every bindable item's gains by Riot stat field (English lines; the numbers are the same in every language). */
export function wodGainTable(data: ItemsFile, wod: WodConstants): Record<string, Record<string, number>> {
  const stats = (id: number) => itemStatParts(itemTooltip(id, "en"));
  const items = wodItems(data, mayhemCatalog(data), (id) => statSetKey(stats(id)), (i) => itemClass(i) === "legendary");
  const out: Record<string, Record<string, number>> = {};
  for (const it of items) {
    if (it.id == null || it.ambiguous) continue;
    const row = upgradeRow(stats(it.id), wod);
    if (!("gap" in row)) out[String(it.id)] = gainsByStat(row);
  }
  return out;
}

/** One patch's gains, item by item (public/data/weapon-of-destiny-changes.json). */
export type WodGainSnapshot = { patch: string; gains: Record<string, Record<string, number>> };
/** The gains of the current patch and of the patch before it, kept by scripts/weapon_of_destiny_changes.ts. */
export type WodChanges = { current: WodGainSnapshot; previous: WodGainSnapshot | null };

/**
 * The next changes file after a data run: a run on a new patch moves the
 * current snapshot to `previous`; a second run on the same patch only
 * replaces `current` and keeps the older patch as the comparison.
 */
export function nextWodChanges(existing: WodChanges | null, now: WodGainSnapshot): WodChanges {
  if (!existing?.current) return { current: now, previous: null };
  if (existing.current.patch === now.patch) return { current: now, previous: existing.previous };
  return { current: now, previous: existing.current };
}

export function readWodChanges(): WodChanges | null {
  try {
    // literal path for the file tracer
    return JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "weapon-of-destiny-changes.json"), "utf-8"));
  } catch {
    return null;
  }
}

const sameGains = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => b[k] != null && Math.abs(a[k] - b[k]) < 1e-6);

/**
 * How a row moved since the previous patch: `before` holds the old gains,
 * `added` means the item was not in the list then. Null when nothing moved,
 * when there is no older patch, or when the changes file is not about the
 * patch the page shows (a failed data run leaves it behind).
 */
export function wodRowChange(
  id: string,
  row: WodRow,
  changes: WodChanges | null,
  patch: string | null,
): { patch: string; since: string; before: Record<string, number> | null } | null {
  const prev = changes?.previous;
  if (!prev || !patch || changes.current.patch !== patch || prev.patch === patch || "gap" in row) return null;
  const before = prev.gains[id];
  if (before && sameGains(before, gainsByStat(row))) return null;
  return { patch, since: prev.patch, before: before ?? null };
}

/** Riot's stat lines of a row with the older patch's gains put back (stats the item no longer has are left out). */
export function withGains(parts: TooltipPart[], gains: Record<string, number>): TooltipPart[] {
  const lines = statLines(parts).filter((l) => l.value?.n && gains[l.value.n] != null);
  return joinLines(lines.map((l) => ({ parts: l.parts.map((p) => (p === l.value ? { n: l.value.n, b: [gains[l.value.n!]] } : p)), value: null })));
}
