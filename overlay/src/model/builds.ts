/**
 * The champion's item builds as wasfun.lol sends them with the per-game rates
 * (ARAMKit's builds, ranked as on the site's Plan tab), and the in-game build
 * strip drawn from them: the core route, the next item to buy and the boots,
 * checked against the items the player holds (the Live Client API's own
 * player row; nothing about other players is read).
 */

/** The languages the site names items in; other languages use English. */
export type ItemLocale = "en" | "zh-TW" | "zh-CN" | "ja" | "ko";

export interface BuildRow {
  wr: number;
  pr: number;
}
export interface BuildCore extends BuildRow {
  /** The three core items in the order most players buy them. */
  order: string[];
  mostPlayed: boolean;
  boots: (BuildRow & { item: string })[];
  starters: (BuildRow & { items: string[] })[];
  /** Items bought after the core, best first. */
  later: (BuildRow & { item: string })[];
}
export interface BuildFamily extends BuildRow {
  key: string;
  names: Partial<Record<ItemLocale, string>>;
  cores: BuildCore[];
}
export interface BuildItem {
  names: Partial<Record<ItemLocale, string>>;
  cost: number | null;
  /** Every id the game may report the item under (base item and Mayhem copies). */
  ids: number[];
}
export interface OverlayBuilds {
  families: BuildFamily[];
  /** Item id ("0" = no boots) to its names, cost and ids. */
  items: Record<string, BuildItem>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isId = (value: unknown): value is string => typeof value === "string" && /^\d{1,7}$/.test(value);
const ITEM_LOCALES: ItemLocale[] = ["en", "zh-TW", "zh-CN", "ja", "ko"];

function names(value: unknown): Partial<Record<ItemLocale, string>> {
  const out: Partial<Record<ItemLocale, string>> = {};
  if (!isObject(value)) return out;
  for (const locale of ITEM_LOCALES) {
    const name = value[locale];
    if (typeof name === "string" && name) out[locale] = name;
  }
  return out;
}

function row(value: unknown): BuildRow | null {
  if (!isObject(value) || !isNumber(value.wr) || !isNumber(value.pr)) return null;
  return { wr: value.wr, pr: value.pr };
}

function itemRows(value: unknown): (BuildRow & { item: string })[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const base = row(entry);
    return base && isObject(entry) && isId(entry.item) ? [{ ...base, item: entry.item }] : [];
  });
}

function core(value: unknown): BuildCore | null {
  const base = row(value);
  if (!base || !isObject(value) || !Array.isArray(value.order) || !value.order.every(isId)) return null;
  const starters = Array.isArray(value.starters)
    ? value.starters.flatMap((entry) => {
        const r = row(entry);
        return r && isObject(entry) && Array.isArray(entry.items) && entry.items.every(isId)
          ? [{ ...r, items: entry.items as string[] }]
          : [];
      })
    : [];
  return {
    ...base,
    order: value.order as string[],
    mostPlayed: value.mostPlayed === true,
    boots: itemRows(value.boots),
    starters,
    later: itemRows(value.later),
  };
}

/** The builds from the site's answer, keeping well-formed rows; null when there are none. */
export function parseBuilds(value: unknown): OverlayBuilds | null {
  if (!isObject(value) || !Array.isArray(value.families) || !isObject(value.items)) return null;
  const families: BuildFamily[] = [];
  for (const entry of value.families) {
    const base = row(entry);
    if (!base || !isObject(entry) || typeof entry.key !== "string" || !Array.isArray(entry.cores)) continue;
    const cores = entry.cores.map(core).filter((c): c is BuildCore => c !== null);
    if (cores.length) families.push({ ...base, key: entry.key, names: names(entry.names), cores });
  }
  if (!families.length) return null;
  const items: Record<string, BuildItem> = {};
  for (const [id, entry] of Object.entries(value.items)) {
    if (!isId(id) || !isObject(entry)) continue;
    items[id] = {
      names: names(entry.names),
      cost: isNumber(entry.cost) ? entry.cost : null,
      ids: Array.isArray(entry.ids) ? entry.ids.filter((n): n is number => Number.isInteger(n)) : [],
    };
  }
  return { families, items };
}

export interface StripItem {
  id: string;
  name: string;
  held: boolean;
}

/** What the build strip shows. */
export interface BuildStripView {
  /** The build family's name ("Crit", "Bruiser", …). */
  family: string;
  /** The core's three items in buy order, each marked when the player holds it. */
  core: StripItem[];
  /** The family's most built core when it is not the one shown. */
  mostBuilt: StripItem[] | null;
  /** The first item of the core, then of the later items, the player does not hold. */
  next: { name: string; cost: number | null } | null;
  /** The best boots for that core, until the player holds a pair. */
  boots: string | null;
  /** The best starting items, at the start of the game only. */
  starter: string[] | null;
}

/** The game's interface language to the language the site names items in. */
export function itemLocale(locale: string): ItemLocale {
  const lower = locale.toLowerCase();
  if (lower.startsWith("zh-tw") || lower.startsWith("zh-hant") || lower.startsWith("zh-hk")) return "zh-TW";
  if (lower.startsWith("zh")) return "zh-CN";
  if (lower.startsWith("ja")) return "ja";
  if (lower.startsWith("ko")) return "ko";
  return "en";
}

/**
 * The strip for the items the player holds (`held`: item ids from the Live
 * Client API). The core shown is the one sharing the most items with what the
 * player already bought, so a player who went another way is followed; with
 * nothing bought (or a tie) it is the best core of the most played family.
 */
export function buildStrip(
  builds: OverlayBuilds,
  held: ReadonlyArray<number>,
  locale: string,
  atStart: boolean,
): BuildStripView | null {
  const lang = itemLocale(locale);
  const holding = new Set(held);
  const isHeld = (id: string) =>
    holding.has(Number(id)) || (builds.items[id]?.ids ?? []).some((alias) => holding.has(alias));
  const name = (id: string) => {
    const known = builds.items[id]?.names;
    return known?.[lang] ?? known?.en ?? id;
  };
  const item = (id: string): StripItem => ({ id, name: name(id), held: isHeld(id) });

  let chosen: { family: BuildFamily; core: BuildCore } | null = null;
  let bestOverlap = -1;
  for (const family of builds.families) {
    for (const candidate of family.cores) {
      const overlap = candidate.order.filter(isHeld).length;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        chosen = { family, core: candidate };
      }
    }
  }
  if (!chosen) return null;
  const { family, core } = chosen;

  const most = family.cores.find((c) => c.mostPlayed);
  const nextId = [...core.order, ...core.later.map((l) => l.item)].find((id) => !isHeld(id));
  const ownsBoots = core.boots.some((b) => b.item !== "0" && isHeld(b.item));
  const bestBoots = core.boots[0];
  const boughtAnything = core.order.some(isHeld);
  const starter = core.starters[0];

  return {
    family: family.names[lang] ?? family.names.en ?? family.key,
    core: core.order.map(item),
    mostBuilt: most && most !== core ? most.order.map(item) : null,
    next: nextId ? { name: name(nextId), cost: builds.items[nextId]?.cost ?? null } : null,
    boots: bestBoots && !ownsBoots ? name(bestBoots.item) : null,
    starter: atStart && !boughtAnything && starter ? starter.items.map(name) : null,
  };
}

/** Seconds into the game during which the strip shows the starting items. */
export const GAME_START_SECONDS = 60;
/** How long the strip stays after a respawn, so the last purchase can be checked. */
export const AFTER_RESPAWN_MS = 5_000;

/**
 * Whether the player can shop for sure: at the start of the game, while dead,
 * and a moment after respawning. The Live Client API says nothing about the
 * fountain, so a recall back to base is not seen here; `stripMode` covers it.
 */
export function shopOpen(
  live: { is_dead: boolean; game_time: number } | null,
  justRespawned: boolean,
): boolean {
  if (!live) return false;
  return live.is_dead || live.game_time < GAME_START_SECONDS || justRespawned;
}

/** The whole strip, or the core route and next item alone. */
export type StripMode = "full" | "compact";

/**
 * How much of the strip to draw. The route stays on screen all game, because
 * the game does not say when the shop is open (a recall mid-game is the usual
 * time to buy); the whole strip shows when the player can shop for sure or
 * the gold in hand pays for the next item.
 */
export function stripMode(shop: boolean, next: BuildStripView["next"], gold: number | null): StripMode {
  if (shop) return "full";
  return next && next.cost !== null && gold !== null && gold >= next.cost ? "full" : "compact";
}
