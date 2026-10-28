import type { ItemsFile } from "@/lib/items/catalog";
import {
  computeChampionBuilds,
  NO_BOOTS,
  resolveBuildItems,
  type BuildRow,
  type FeedBuilds,
} from "@/lib/champions/champion-builds";

/**
 * A champion's item builds for the desktop overlay, sent with the per-game
 * champion rates (/api/overlay/champion-rates) so the overlay draws them
 * without a rebuild. The same ARAMKit builds the Plan tab shows, ranked the
 * same way (best win rate among rows with `minGames` games, the most played
 * core marked), trimmed to what an in-game strip draws: the top build
 * families, their top cores in the order players buy them, and each core's
 * boots and starters. Rows under `minGames` games are left out, numbers carry
 * one decimal and no game counts. Names come in the overlay's languages, so
 * the overlay needs no item or label table of its own. `fits` carries, for
 * each augment (augmentNameId), the items this champion's players won most
 * with while holding it, for the overlay to show once it knows the card taken.
 * The answer is off with the augment-stats kill switch, so fits ride along.
 * Each core also lists the items most bought after it (`later`), and each
 * item its gold cost and every id the game may report it under (`ids`: the
 * base item and its Mayhem copies), so the overlay can tell which items the
 * player already holds and what to buy next.
 */

/** The languages the overlay draws in, as message-file locale codes. */
export const OVERLAY_LOCALES = ["en", "zh-TW", "zh-CN", "ja", "ko"] as const;
export type OverlayLocale = (typeof OVERLAY_LOCALES)[number];
export type Names = Record<OverlayLocale, string>;

/** The few labels the strip needs, per language (messages/*.json `itemBuild`). */
export type OverlayBuildLabels = Record<OverlayLocale, { noBoots: string; family: Record<string, string> }>;

/** `pr`: share of the row above it (a family's share of the champion's games, a core's of its family, boots' of the buy order). */
export type OverlayBuildRow = { wr: number; pr: number };
export type OverlayCore = OverlayBuildRow & {
  /** The core's three items in the order most players buy them. */
  order: string[];
  mostPlayed: boolean;
  boots: (OverlayBuildRow & { item: string })[];
  starters: (OverlayBuildRow & { items: string[] })[];
  /** Items bought after the core, best first. */
  later: (OverlayBuildRow & { item: string })[];
};
export type OverlayFamily = OverlayBuildRow & { key: string; names: Names; cores: OverlayCore[] };
/** `lift`: ARAMKit's lift for the item with the augment, in points. */
export type OverlayFit = { item: string; wr: number; lift: number };
export type OverlayBuilds = {
  families: OverlayFamily[];
  fits: Record<string, OverlayFit[]>;
  /**
   * Every item id above ("0" = no boots), with its names, art, gold cost and
   * the ids the game can report it under.
   */
  items: Record<string, { names: Names; icon: string | null; cost: number | null; ids: number[] }>;
};

export const OVERLAY_BUILD_LIMITS = { families: 3, cores: 3, boots: 3, starters: 2, later: 3, fits: 3 } as const;

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const short = (r: BuildRow): OverlayBuildRow => ({ wr: oneDecimal(r.wr), pr: oneDecimal(r.share) });

/** Null when the champion has no builds with enough games. */
export function computeOverlayBuilds(
  feed: FeedBuilds | null | undefined,
  itemsFile: ItemsFile,
  labels: OverlayBuildLabels,
  minGames: number,
): OverlayBuilds | null {
  const builds = computeChampionBuilds(feed, minGames, { augmentStats: true });
  if (!builds) return null;
  const solid = <T extends BuildRow>(rows: T[]) => rows.filter((r) => r.games >= minGames);

  const families: OverlayFamily[] = [];
  for (const family of solid(builds.families).slice(0, OVERLAY_BUILD_LIMITS.families)) {
    const ranked = solid(family.cores);
    const shown = ranked.slice(0, OVERLAY_BUILD_LIMITS.cores);
    // The most played core always shows, after the best ones when it is not among them.
    const most = ranked.find((c) => c.mostBuilt);
    if (most && !shown.includes(most)) shown.push(most);
    const cores: OverlayCore[] = [];
    for (const core of shown) {
      const route = core.routes[0];
      if (!route) continue;
      cores.push({
        ...short(core),
        order: route.order,
        mostPlayed: core.mostBuilt,
        boots: solid(route.boots).slice(0, OVERLAY_BUILD_LIMITS.boots).map((b) => ({ ...short(b), item: b.item })),
        starters: solid(route.starters).slice(0, OVERLAY_BUILD_LIMITS.starters).map((s) => ({ ...short(s), items: s.items })),
        later: solid(route.later).slice(0, OVERLAY_BUILD_LIMITS.later).map((l) => ({ ...short(l), item: l.item })),
      });
    }
    if (!cores.length) continue;
    const names = Object.fromEntries(
      OVERLAY_LOCALES.map((locale) => [locale, labels[locale].family[family.key] ?? family.key]),
    ) as Names;
    families.push({ ...short(family), key: family.key, names, cores });
  }
  if (!families.length) return null;
  const fits: OverlayBuilds["fits"] = {};
  for (const [augment, list] of Object.entries(builds.fits)) {
    const rows = solid(list).slice(0, OVERLAY_BUILD_LIMITS.fits);
    if (rows.length) fits[augment] = rows.map((r) => ({ item: r.item, wr: oneDecimal(r.wr), lift: oneDecimal(r.lift) }));
  }

  const ids = new Set<string>();
  for (const f of families) {
    for (const c of f.cores) {
      c.order.forEach((id) => ids.add(id));
      c.boots.forEach((b) => ids.add(b.item));
      c.starters.forEach((s) => s.items.forEach((id) => ids.add(id)));
      c.later.forEach((l) => ids.add(l.item));
    }
  }
  for (const list of Object.values(fits)) list.forEach((f) => ids.add(f.item));
  const perLocale = OVERLAY_LOCALES.map((locale) => resolveBuildItems([...ids], itemsFile, locale));
  const catalog = [...itemsFile.items, ...itemsFile.mayhemExclusive].filter((it) => it.id != null);
  const byId = new Map(catalog.map((it) => [it.id, it]));
  const items: OverlayBuilds["items"] = {};
  for (const id of ids) {
    if (id === NO_BOOTS) {
      items[id] = {
        names: Object.fromEntries(OVERLAY_LOCALES.map((l) => [l, labels[l].noBoots])) as Names,
        icon: null,
        cost: null,
        ids: [],
      };
      continue;
    }
    const en = perLocale[0][id];
    // An id the catalog does not hold is left out, as on the Plan tab; the
    // overlay shows the row without that item's name rather than a guess.
    if (!en) continue;
    const row = byId.get(Number(id));
    const name = row?.name.toLowerCase();
    items[id] = {
      names: Object.fromEntries(OVERLAY_LOCALES.map((l, i) => [l, perLocale[i][id]?.name ?? en.name])) as Names,
      icon: en.icon,
      cost: typeof row?.cost === "number" ? row.cost : null,
      // The base item and its Mayhem copies share a name; the game reports any of them.
      ids: [...new Set(catalog.filter((it) => it.name.toLowerCase() === name).map((it) => it.id as number))].sort((a, b) => a - b),
    };
  }
  return { families, fits, items };
}
