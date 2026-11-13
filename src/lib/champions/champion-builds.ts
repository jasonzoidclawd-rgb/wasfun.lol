import type { Item } from "@/lib/types";
import type { ItemsFile } from "@/lib/items/catalog";
import { itemIdentifier, mayhemCounterpart } from "@/lib/items/catalog";
import { localizedName } from "@/lib/i18n/localized-name";

/**
 * A champion's item builds as its provider publishes them (build feed
 * `champions[slug].builds`, scripts/aramkit_normalize.py `_builds`): build
 * families (lethality, crit, …) → core sets of three items → the orders
 * players bought them in, each with its starters, boots and later items; and
 * the items bought in each of slots 1-6.
 *
 * Every row carries a relative number, `vs`: its win rate minus the
 * games-weighted win rate of the rows it is listed with (cores against their
 * family, boots against the other boots, slot 3 items against the other slot 3
 * items). Never against the champion's overall win rate: a core counts only
 * games that finished three items, and later slots only games long enough to
 * reach them, so comparing across those lines measures game length, not the
 * build.
 *
 * Public on champion pages (owner decision 2026-10-14, show everything the
 * provider carries). Item builds are not augment statistics, so the augment
 * kill switch does not remove them. Item fits are: `fits` (for each augment,
 * the items this champion's players bought while holding it, with the win rate
 * of those games and the provider's lift) is filled only when the caller says
 * augment statistics are on.
 */

type FeedRow = { games?: number | null; share?: number | null; pickRate?: number | null; winRate?: number | null };
type FeedItemRow = FeedRow & { item?: string | null };
type FeedRoute = FeedRow & { order?: string[]; starters?: (FeedRow & { items?: string[] })[]; boots?: FeedItemRow[]; later?: FeedItemRow[] };
type FeedCore = FeedRow & { items?: string[]; routeCoverage?: number | null; routes?: FeedRoute[] };
type FeedFamily = FeedRow & { key?: string; cores?: FeedCore[] };
type FeedFitRow = FeedItemRow & { lift?: number | null };
export type FeedBuilds = {
  variant?: string;
  games?: number | null;
  pickRate?: number | null;
  families?: FeedFamily[];
  slots?: Record<string, FeedItemRow[]>;
  /** By augmentNameId (scripts/aramkit_normalize.py `_item_fits`). */
  itemFits?: Record<string, FeedFitRow[]>;
  /**
   * By augmentNameId: the builds of the games that held the augment, in this
   * same layout cut short (scripts/aramkit_normalize.py `_augment_builds`, the
   * champion's most played augments only).
   */
  augmentBuilds?: Record<string, FeedBuilds>;
};

/** Item id "0" is the provider's "finished no boots". */
export const NO_BOOTS = "0";

export type BuildRow = { games: number; share: number; wr: number; vs: number | null };
export type BuildItemRow = BuildRow & { item: string };
export type BuildStarter = BuildRow & { items: string[] };
export type BuildRoute = BuildRow & { order: string[]; starters: BuildStarter[]; boots: BuildItemRow[]; later: BuildItemRow[] };
export type BuildCore = BuildRow & { items: string[]; routes: BuildRoute[]; mostBuilt: boolean };
export type BuildFamily = BuildRow & { key: string; cores: BuildCore[] };
/** `lift`: the provider's lift for the item with this augment, in points. */
export type BuildFit = BuildItemRow & { lift: number };
export type ChampionBuilds = {
  games: number | null;
  families: BuildFamily[];
  slots: { slot: number; rows: BuildItemRow[] }[];
  /** By augmentNameId, best first (`ranked`); empty while augment statistics are off. */
  fits: Record<string, BuildFit[]>;
  /** By augmentNameId: the builds of games that held it (`augmentBuilds`); empty while augment statistics are off. */
  byAugment: Record<string, ChampionBuilds>;
};

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Rows with games, a share and a win rate; anything else is dropped, never guessed. */
export function rows<T extends FeedRow, U>(list: T[] | undefined, shareKey: "share" | "pickRate", make: (r: T, base: BuildRow) => U | null): U[] {
  const out: U[] = [];
  for (const r of list ?? []) {
    const share = r[shareKey];
    if (!num(r.games) || r.games <= 0 || !num(share) || !num(r.winRate)) continue;
    const made = make(r, { games: r.games, share, wr: r.winRate, vs: null });
    if (made) out.push(made);
  }
  return out;
}

/** Each row's win rate minus the games-weighted win rate of its siblings (all rows when `against` is null). */
export function relative<T extends BuildRow>(list: T[], against: number | null = null): T[] {
  let base = against;
  if (base === null) {
    const games = list.reduce((s, r) => s + r.games, 0);
    if (list.length < 2 || games <= 0) return list;
    base = list.reduce((s, r) => s + r.wr * r.games, 0) / games;
  }
  return list.map((r) => ({ ...r, vs: round1(r.wr - (base as number)) }));
}

/**
 * Best first: rows with at least `minGames` games by win rate, then the thinner
 * rows by games, so a rare row on a lucky streak never takes the top spot.
 */
export function ranked<T extends BuildRow>(list: T[], minGames: number): T[] {
  const solid = list.filter((r) => r.games >= minGames).sort((a, b) => b.wr - a.wr || b.games - a.games);
  const thin = list.filter((r) => r.games < minGames).sort((a, b) => b.games - a.games);
  return [...solid, ...thin];
}

const ids = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length > 0 && v.every((i) => typeof i === "string" && i) ? (v as string[]) : null;
const one = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/**
 * Families and buy orders stay most played first (a family is a style to pick,
 * a buy order is how most players build the core); cores, starters, boots,
 * later items and slot items are ranked best first (`ranked`), and the most
 * played core is marked.
 */
export function computeChampionBuilds(
  builds: FeedBuilds | null | undefined,
  minGames: number,
  { augmentStats = false }: { augmentStats?: boolean } = {},
): ChampionBuilds | null {
  if (!builds || typeof builds !== "object") return null;
  const families = relative(
    rows(builds.families, "pickRate", (f, base) => {
      if (typeof f.key !== "string" || !f.key) return null;
      const cores = rows(f.cores, "share", (c, cb) => {
        const items = ids(c.items);
        if (!items) return null;
        const routes = rows(c.routes, "share", (r, rb) => {
          const order = ids(r.order);
          if (!order) return null;
          return {
            ...rb,
            order,
            starters: ranked(relative(rows(r.starters, "share", (s, sb) => (ids(s.items) ? { ...sb, items: ids(s.items)! } : null))), minGames),
            boots: ranked(relative(rows(r.boots, "share", (b, bb) => (one(b.item) ? { ...bb, item: b.item! } : null))), minGames),
            later: ranked(relative(rows(r.later, "share", (l, lb) => (one(l.item) ? { ...lb, item: l.item! } : null))), minGames),
          };
        });
        return { ...cb, items, routes: relative(routes, cb.wr), mostBuilt: false };
      });
      if (!cores.length) return null;
      const most = cores.reduce((a, b) => (b.games > a.games ? b : a));
      most.mostBuilt = true;
      return { ...base, key: f.key, cores: ranked(relative(cores, base.wr), minGames) };
    }),
  );
  const slots: ChampionBuilds["slots"] = [];
  for (const [label, list] of Object.entries(builds.slots ?? {})) {
    const slot = Number(label);
    if (!Number.isInteger(slot) || slot < 1) continue;
    const r = ranked(relative(rows(list, "pickRate", (x, b) => (one(x.item) ? { ...b, item: x.item! } : null))), minGames);
    if (r.length) slots.push({ slot, rows: r });
  }
  slots.sort((a, b) => a.slot - b.slot);
  if (!families.length && !slots.length) return null;
  const fits: ChampionBuilds["fits"] = {};
  if (augmentStats) {
    for (const [augment, list] of Object.entries(builds.itemFits ?? {})) {
      const r = ranked(rows(list, "share", (x, b) => (one(x.item) && num(x.lift) ? { ...b, item: x.item!, lift: x.lift } : null)), minGames);
      if (r.length) fits[augment] = r;
    }
  }
  const byAugment: ChampionBuilds["byAugment"] = {};
  if (augmentStats) {
    for (const [augment, sub] of Object.entries(builds.augmentBuilds ?? {})) {
      // one level only: a per-augment build never carries builds of its own
      const b = sub && typeof sub === "object" ? computeChampionBuilds({ ...sub, augmentBuilds: undefined, itemFits: undefined }, minGames) : null;
      if (b && b.families.length) byAugment[augment] = b;
    }
  }
  return { games: num(builds.games) ? builds.games : null, families, slots, fits, byAugment };
}

/**
 * The build a player holding `augment` should open on: the headline core of
 * the games that held it, when the provider publishes one with `minGames`
 * games; otherwise null (callers fall back to the champion's own, and say so).
 */
export function augmentHeadlineCore(b: ChampionBuilds | null, augment: string, minGames: number): BuildCore | null {
  return headlineCore(b?.byAugment[augment] ?? null, minGames);
}

/**
 * The items that fit the augments a player holds: for each held augment with
 * fits, its best `perAugment` items among rows with `minGames` games, in the
 * order the augments were taken.
 */
export function fitsForAugments(
  b: ChampionBuilds,
  held: string[],
  minGames: number,
  perAugment = 3,
): { augment: string; rows: BuildFit[] }[] {
  const out: { augment: string; rows: BuildFit[] }[] = [];
  for (const augment of held) {
    const rows = (b.fits[augment] ?? []).filter((r) => r.games >= minGames).slice(0, perAugment);
    if (rows.length) out.push({ augment, rows });
  }
  return out;
}

/**
 * The core a champion's Plan tab opens on: the most played family's best core
 * (`ranked`), only when it has `minGames` games of its own.
 */
export function headlineCore(b: ChampionBuilds | null, minGames: number): BuildCore | null {
  const core = b?.families[0]?.cores[0] ?? null;
  return core && core.games >= minGames ? core : null;
}

/** Every item id the builds name, "no boots" left out. */
export function buildItemIds(b: ChampionBuilds): string[] {
  const out = new Set<string>();
  for (const f of b.families) {
    for (const c of f.cores) {
      c.items.forEach((i) => out.add(i));
      for (const r of c.routes) {
        r.order.forEach((i) => out.add(i));
        r.starters.forEach((s) => s.items.forEach((i) => out.add(i)));
        [...r.boots, ...r.later].forEach((x) => out.add(x.item));
      }
    }
  }
  for (const s of b.slots) s.rows.forEach((x) => out.add(x.item));
  for (const list of Object.values(b.fits)) list.forEach((x) => out.add(x.item));
  for (const sub of Object.values(b.byAugment)) buildItemIds(sub).forEach((i) => out.add(i));
  out.delete(NO_BOOTS);
  return [...out];
}

export type BuildItemInfo = { name: string; icon: string | null; href: string | null };

/**
 * Display name, art and page for each item id, in the viewer's language. The
 * provider's ids can be another copy of a Mayhem item (Hubris is 126697), so
 * the Mayhem row of the same name supplies the link and art when there is one.
 * An id the catalog does not hold is left out of the map; the section then
 * shows the bare id rather than guessing a name.
 */
export function resolveBuildItems(itemIds: string[], data: ItemsFile, locale: string): Record<string, BuildItemInfo> {
  const byId = new Map<number, Item>();
  for (const it of [...data.items, ...data.mayhemExclusive]) if (it.id != null && !byId.has(it.id)) byId.set(it.id, it);
  const out: Record<string, BuildItemInfo> = {};
  for (const raw of itemIds) {
    const row = byId.get(Number(raw));
    if (!row) continue;
    const shown = mayhemCounterpart(data, row) ?? row;
    const ident = itemIdentifier(shown);
    // the Mayhem row can carry only the English name (Rite of Ruin, 16.22): the id's own row then names it
    const own = localizedName(shown, locale);
    const name = shown !== row && own === shown.name ? localizedName(row, locale) : own;
    out[raw] = { name, icon: shown.icon ?? row.icon ?? null, href: ident ? `/items/${ident}` : null };
  }
  return out;
}
