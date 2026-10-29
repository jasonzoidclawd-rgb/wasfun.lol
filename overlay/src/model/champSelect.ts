// What the champion select panel works out from the client's view of champion
// select and the site's champion strengths. Pure.

import type { BuildCore, BuildFamily, OverlayBuilds } from "./builds";
import { nameLocale } from "./itemSet";
import type { TierLetter } from "./presentation";

/** The player's champion, their team and the bench, as Riot's champion keys (champ_select.rs). */
export interface ChampSelectView {
  own: number | null;
  team: number[];
  bench: number[];
}

const isChampionId = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;
const ids = (value: unknown): number[] => (Array.isArray(value) ? value.filter(isChampionId) : []);

/** The view from the app's answer; null when it has none (not in champion select). */
export function parseChampSelectView(value: unknown): ChampSelectView | null {
  if (typeof value !== "object" || value === null) return null;
  const view = value as Record<string, unknown>;
  return {
    own: isChampionId(view.own) ? view.own : null,
    team: ids(view.team),
    bench: ids(view.bench),
  };
}

/** One champion's tier and rates as /api/overlay/champion-strength sends them. */
export interface ChampionStrength {
  id: number;
  slug: string;
  tier: TierLetter;
  rank: number | null;
  /** Percent. */
  wr: number | null;
  pr: number | null;
}

export interface ChampionCatalog {
  patch: string | null;
  byId: ReadonlyMap<number, ChampionStrength>;
}

const TIER_LETTERS = new Set<string>(["S+", "S", "A", "B", "C"]);
const isPercent = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

/** The catalog from the site's answer, keeping well-formed rows; null when there is none. */
export function parseChampionStrength(body: unknown): ChampionCatalog | null {
  if (typeof body !== "object" || body === null) return null;
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.champions)) return null;
  const byId = new Map<number, ChampionStrength>();
  for (const row of record.champions) {
    if (typeof row !== "object" || row === null) continue;
    const { id, slug, tier, rank, wr, pr } = row as Record<string, unknown>;
    if (!isChampionId(id) || typeof slug !== "string" || typeof tier !== "string" || !TIER_LETTERS.has(tier)) continue;
    byId.set(id, {
      id,
      slug,
      tier: tier as TierLetter,
      rank: typeof rank === "number" && Number.isInteger(rank) ? rank : null,
      wr: isPercent(wr) ? wr : null,
      pr: isPercent(pr) ? pr : null,
    });
  }
  if (byId.size === 0) return null;
  return { patch: typeof record.patch === "string" ? record.patch : null, byId };
}

const round1 = (value: number) => Math.round(value * 10) / 10 || 0;

export interface ChampionRow {
  id: number;
  /** Null for a champion the site has no numbers for. */
  strength: ChampionStrength | null;
  /** Win rate points above (positive) or below the player's own champion; null for the own row or when either is unknown. */
  gap: number | null;
}

export interface PanelRows {
  own: ChampionRow | null;
  /** The bench, strongest win rate first, champions without numbers last. */
  bench: ChampionRow[];
}

/** The own champion and the bench as rows, the bench set against the own champion. */
export function panelRows(view: ChampSelectView, catalog: ChampionCatalog | null): PanelRows {
  const strengthOf = (id: number) => catalog?.byId.get(id) ?? null;
  const ownWr = view.own === null ? null : (strengthOf(view.own)?.wr ?? null);
  const row = (id: number, withGap: boolean): ChampionRow => {
    const strength = strengthOf(id);
    const wr = strength?.wr ?? null;
    return { id, strength, gap: withGap && wr !== null && ownWr !== null ? round1(wr - ownWr) : null };
  };
  const bench = view.bench
    .map((id, order) => ({ order, row: row(id, true) }))
    .sort((a, b) => {
      const wrA = a.row.strength?.wr ?? -1;
      const wrB = b.row.strength?.wr ?? -1;
      return wrB - wrA || a.order - b.order;
    })
    .map((entry) => entry.row);
  return { own: view.own === null ? null : row(view.own, false), bench };
}

/** The player's team in pick order, own champion included, for the panel's row of portraits. */
export function teamRows(view: ChampSelectView, catalog: ChampionCatalog | null): ChampionRow[] {
  return view.team.map((id) => ({ id, strength: catalog?.byId.get(id) ?? null, gap: null }));
}

/** The bench champion worth swapping to: the strongest, when it beats the player's own by at least `notable` points. */
export function bestSwapId(bench: readonly ChampionRow[], notable: number): number | null {
  const best = bench[0];
  return best && best.gap !== null && best.gap >= notable ? best.id : null;
}

/** A win rate with no edge either way: every game has two teams, so the pick-weighted average champion wins half. */
export const EVEN_WIN_RATE = 50;

export interface TeamStrength {
  /** The team's champions' average win rate, percent, one decimal. */
  average: number;
  /** Points above (positive) or below an even 50%. */
  edge: number;
  /** Champions the average is over, of those on the team. */
  known: number;
  total: number;
}

/** The player's own team's champions' average win rate; null when none has a number. Allies only: the other team is not visible. */
export function teamStrength(view: ChampSelectView, catalog: ChampionCatalog | null): TeamStrength | null {
  const rates = view.team
    .map((id) => catalog?.byId.get(id)?.wr ?? null)
    .filter((wr): wr is number => wr !== null);
  if (rates.length === 0) return null;
  const average = rates.reduce((sum, wr) => sum + wr, 0) / rates.length;
  return {
    average: round1(average),
    edge: round1(average - EVEN_WIN_RATE),
    known: rates.length,
    total: view.team.length,
  };
}

/** The build the panel lists: the champion's most played family and its first core. */
export interface BuildPath {
  name: string;
  /** Win rate of the core, percent. */
  wr: number;
  start: string[];
  boots: string | null;
  core: string[];
  later: string[];
}

const MAX_LATER = 3;

/** First `pick` rows of the first core that has any. */
function firstOf<T>(cores: BuildCore[], pick: (core: BuildCore) => T[]): T | undefined {
  for (const core of cores) {
    const rows = pick(core);
    if (rows.length) return rows[0];
  }
  return undefined;
}

/**
 * The build path to show for the champion in the language of `locale`: its
 * most played family, that family's first core in buy order, the starting
 * items and boots most players take with it, and the first items bought after.
 * Item names come in the site's five item languages, English otherwise.
 */
export function buildPath(builds: OverlayBuilds | null, locale: string): BuildPath | null {
  if (!builds || builds.families.length === 0) return null;
  const family: BuildFamily = [...builds.families].sort((a, b) => b.pr - a.pr)[0];
  const core = family.cores.find((entry) => entry.mostPlayed) ?? family.cores[0];
  if (!core) return null;
  const language = nameLocale(locale);
  const name = (id: string) => builds.items[id]?.names[language] ?? builds.items[id]?.names.en ?? id;
  const starter = firstOf(family.cores, (entry) => entry.starters);
  const boots = firstOf(family.cores, (entry) => entry.boots.filter((row) => row.item !== "0"));
  const later = firstOf(family.cores, (entry) => (entry.later.length ? [entry.later] : []));
  return {
    name: family.names[language] ?? family.names.en ?? family.key,
    wr: core.wr,
    start: starter ? starter.items.map(name) : [],
    boots: boots ? name(boots.item) : null,
    core: core.order.map(name),
    later: (later ?? []).slice(0, MAX_LATER).map((row) => name(row.item)),
  };
}
