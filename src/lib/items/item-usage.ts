import { readFileSync } from "node:fs";
import path from "node:path";
import type { Item } from "@/lib/types";
import type { ItemsFile } from "@/lib/items/catalog";

/**
 * Who builds an item, summed across champions from the provider's
 * per-champion rows (build feed `champions[slug].builds`, ARAMKit):
 *
 * - `champions`: each champion that finished the item, with its win rate in
 *   those games, its share of the champion's games (`pr`) and `vs`, that win
 *   rate minus the games-weighted win rate of the champion's other finished
 *   items (this item's own games left out, else the gap shrinks toward zero).
 *   Never against the champion's overall win rate: finishing an item takes a
 *   longer game, so that comparison would measure game length.
 * - `augments`: the augments the item's buyers held, every champion's rows for
 *   the pair added up (`builds.itemFits`), with the provider's lift weighted
 *   by games. Augment statistics: the caller drops them while the kill switch
 *   is off.
 *
 * These are wasfun's sums of the provider's rows, not the provider's own item
 * rankings. Only rows with `minGames` games count. Keyed by item name (lower
 * case), because the provider names an item by the base id (3031) or another
 * copy (126697) while the page is the Mayhem row of the same name.
 *
 * Server-only. Pages get a few rows of rates, never game counts.
 */

type FeedRow = { item?: string | null; games?: number | null; pickRate?: number | null; share?: number | null; winRate?: number | null; lift?: number | null };
export type UsageFeed = {
  champions?: Record<string, { builds?: { items?: FeedRow[]; itemFits?: Record<string, FeedRow[]> } | null }>;
};

export type ItemChampionRow = { slug: string; wr: number; pr: number; vs: number | null };
export type ItemAugmentRow = { augmentId: string; wr: number; lift: number };
export type ItemUsage = { champions: ItemChampionRow[]; augments: ItemAugmentRow[] };

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const round1 = (v: number) => Math.round(v * 10) / 10;

/** Item name (lower case) → usage, best win rate first in each list. */
export function computeItemUsage(feed: UsageFeed, items: ItemsFile, minGames: number): Map<string, ItemUsage> {
  const nameOf = new Map<string, string>();
  for (const it of [...items.items, ...items.mayhemExclusive] as Item[]) {
    if (it.id != null && !nameOf.has(String(it.id))) nameOf.set(String(it.id), it.name.toLowerCase());
  }
  const key = (id: unknown) => (typeof id === "string" ? (nameOf.get(id) ?? null) : null);

  type Acc = { games: number; wins: number; share: number; lift: number };
  const add = (m: Map<string, Acc>, k: string, games: number, wr: number, share = 0, lift = 0) => {
    const a = m.get(k) ?? { games: 0, wins: 0, share: 0, lift: 0 };
    a.games += games;
    a.wins += (games * wr) / 100;
    a.share += share;
    a.lift += games * lift;
    m.set(k, a);
  };

  const champions = new Map<string, ItemChampionRow[]>();
  const augments = new Map<string, Map<string, Acc>>();
  for (const [slug, champ] of Object.entries(feed.champions ?? {})) {
    const builds = champ?.builds;
    if (!builds) continue;
    // One champion can list two copies of the same item; they count as one.
    const byItem = new Map<string, Acc>();
    for (const r of builds.items ?? []) {
      const k = key(r.item);
      if (!k || !num(r.games) || r.games <= 0 || !num(r.winRate) || !num(r.pickRate)) continue;
      add(byItem, k, r.games, r.winRate, r.pickRate);
    }
    const all = [...byItem.values()].reduce((s, a) => ({ games: s.games + a.games, wins: s.wins + a.wins }), { games: 0, wins: 0 });
    for (const [k, a] of byItem) {
      if (a.games < minGames) continue;
      const wr = (a.wins / a.games) * 100;
      const others = all.games - a.games;
      const vs = others > 0 ? round1(wr - ((all.wins - a.wins) / others) * 100) : null;
      const row = { slug, wr: round1(wr), pr: round1(a.share), vs };
      champions.set(k, [...(champions.get(k) ?? []), row]);
    }
    for (const [augment, rows] of Object.entries(builds.itemFits ?? {})) {
      for (const r of rows ?? []) {
        const k = key(r.item);
        if (!k || !num(r.games) || r.games <= 0 || !num(r.winRate) || !num(r.lift)) continue;
        const m = augments.get(k) ?? new Map<string, Acc>();
        add(m, augment, r.games, r.winRate, 0, r.lift);
        augments.set(k, m);
      }
    }
  }

  const out = new Map<string, ItemUsage>();
  for (const k of new Set([...champions.keys(), ...augments.keys()])) {
    const champs = (champions.get(k) ?? []).sort((a, b) => b.wr - a.wr || a.slug.localeCompare(b.slug));
    const augs = [...(augments.get(k) ?? new Map<string, Acc>())]
      .filter(([, a]) => a.games >= minGames)
      .map(([augmentId, a]) => ({ augmentId, wr: round1((a.wins / a.games) * 100), lift: round1(a.lift / a.games) }))
      .sort((a, b) => b.wr - a.wr || a.augmentId.localeCompare(b.augmentId));
    if (champs.length || augs.length) out.set(k, { champions: champs, augments: augs });
  }
  return out;
}

let cached: Map<string, ItemUsage> | null = null;

/** The usage of one item by its English name; null when the feed has none. */
export function loadItemUsage(name: string, items: ItemsFile, minGames: number): ItemUsage | null {
  if (!cached) {
    try {
      const feed = JSON.parse(
        readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"),
      ) as UsageFeed;
      cached = computeItemUsage(feed, items, minGames);
    } catch {
      cached = new Map();
    }
  }
  return cached.get(name.toLowerCase()) ?? null;
}
