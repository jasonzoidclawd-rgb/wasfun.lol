/**
 * Member stats (/member-stats): turns the match-store views of
 * supabase/migrations/20261127_member_match_stats.sql into what the page shows.
 * Pure: the rows come from ./read.ts, the names from the public catalogs.
 *
 * Every shown row carries the count it rests on, and a row under its threshold
 * is dropped and counted as hidden, never shown with a warning. No win rate is
 * read or produced anywhere here (Riot bans augment win rates).
 */

/** A champion's band needs this many games in the patch (p10 and p90 are each 10 games out of 100). */
export const MIN_CHAMPION_GAMES = 100;
/** An augment's take rate needs this many sightings in the patch… */
export const MIN_AUGMENT_SEEN = 30;
/** …from at least this many overlays, so one heavy player cannot pass for many. */
export const MIN_AUGMENT_DEVICES = 5;
/** Augment-damage share needs this many players who took the augment and saved a replay. */
export const MIN_DAMAGE_HOLDERS = 30;

export type Triple = [number, number, number];

export type ChampionBandRow = {
  patch: string;
  champion_slug: string;
  games: number;
  dpm: number[] | null;
  taken_games: number;
  taken_pm: number[] | null;
  gold_games: number;
  gold_pm: number[] | null;
};

export type OfferRow = {
  patch: string;
  augment_slug: string | null;
  round: number | null;
  seen: number;
  taken: number;
  devices: number;
};

export type DamageShareRow = { patch: string; augment_slug: string; holders: number; share: number[] | null };

export const RECORD_MEASURES = ["dpm", "damage", "kills", "gold_pm", "game_kills", "game_length"] as const;
export type RecordMeasure = (typeof RECORD_MEASURES)[number];
export type RecordRow = {
  patch: string;
  measure: string;
  place: number;
  champion_slug: string | null;
  value: number;
  duration_seconds: number;
  out_of: number;
};

export type Named = { slug: string; name: string; icon?: string };

const triple = (v: number[] | null | undefined): Triple | null =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === "number" && Number.isFinite(n)) ? [v[0], v[1], v[2]] : null;

/** "26.23" > "26.5" > "25.24": newest first. */
export function comparePatchesDesc(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (d) return Number.isNaN(d) ? b.localeCompare(a) : d;
  }
  return 0;
}

/** Patches with at least one champion band to show, newest first. */
export function patchesWithData(bands: ChampionBandRow[]): string[] {
  const set = new Set(bands.filter((r) => r.games >= MIN_CHAMPION_GAMES).map((r) => r.patch));
  return [...set].sort(comparePatchesDesc);
}

/** The requested patch when it has data, else the newest that does. */
export function pickPatch(available: string[], requested: string | undefined): string | null {
  if (requested && available.includes(requested)) return requested;
  return available[0] ?? null;
}

export type Band = { values: Triple; games: number } | null;
export type ChampionBand = Named & { games: number; dpm: Band; taken: Band; gold: Band };

/**
 * One row per champion with enough games; each measure separately needs
 * enough games with that number filled, else it is a gap (null), never zero.
 */
export function championBands(rows: ChampionBandRow[], patch: string, champions: Named[]) {
  const bySlug = new Map(champions.map((c) => [c.slug, c]));
  const band = (values: number[] | null, games: number): Band => {
    const t = triple(values);
    return t && games >= MIN_CHAMPION_GAMES ? { values: t, games } : null;
  };
  const inPatch = rows.filter((r) => r.patch === patch);
  const shown: ChampionBand[] = [];
  for (const r of inPatch) {
    const champ = bySlug.get(r.champion_slug);
    if (!champ || r.games < MIN_CHAMPION_GAMES) continue;
    shown.push({
      ...champ,
      games: r.games,
      dpm: band(r.dpm, r.games),
      taken: band(r.taken_pm, r.taken_games),
      gold: band(r.gold_pm, r.gold_games),
    });
  }
  shown.sort((a, b) => a.name.localeCompare(b.name));
  return { rows: shown, hidden: inPatch.length - shown.length, games: inPatch.reduce((n, r) => n + r.games, 0) };
}

/** 95% Wilson interval of `taken` out of `seen`, as fractions. */
export function wilson(taken: number, seen: number): [number, number] {
  if (seen <= 0) return [0, 1];
  const z = 1.959964;
  const p = taken / seen;
  const denom = 1 + (z * z) / seen;
  const centre = (p + (z * z) / (2 * seen)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / seen + (z * z) / (4 * seen * seen))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export type TakeRate = { rate: number; low: number; high: number; seen: number; taken: number; devices: number };
export type AugmentTake = Named & TakeRate;

function takeRate(r: OfferRow): TakeRate {
  const [low, high] = wilson(r.taken, r.seen);
  return { rate: r.taken / r.seen, low, high, seen: r.seen, taken: r.taken, devices: r.devices };
}

/** Take rate when seen, per augment (most-taken first) and per pick round. */
export function offerRates(rows: OfferRow[], patch: string, augments: Named[]) {
  const bySlug = new Map(augments.map((a) => [a.slug, a]));
  const perAugment = rows.filter((r) => r.patch === patch && r.augment_slug !== null && r.round === null);
  const shown: AugmentTake[] = [];
  for (const r of perAugment) {
    const augment = bySlug.get(r.augment_slug!);
    if (!augment || r.seen < MIN_AUGMENT_SEEN || r.devices < MIN_AUGMENT_DEVICES) continue;
    shown.push({ ...augment, ...takeRate(r) });
  }
  shown.sort((a, b) => b.rate - a.rate || b.seen - a.seen);
  const rounds = rows
    .filter((r) => r.patch === patch && r.augment_slug === null && r.round !== null && r.seen >= MIN_AUGMENT_SEEN && r.devices >= MIN_AUGMENT_DEVICES)
    .map((r) => ({ round: r.round!, ...takeRate(r) }))
    .sort((a, b) => a.round - b.round);
  return { rows: shown, hidden: perAugment.length - shown.length, rounds };
}

export type DamageShare = Named & { holders: number; share: Triple };

/** Players who took each augment: quartiles of the share of their damage that Riot counted as augment damage. */
export function damageShares(rows: DamageShareRow[], patch: string, augments: Named[]) {
  const bySlug = new Map(augments.map((a) => [a.slug, a]));
  const inPatch = rows.filter((r) => r.patch === patch);
  const shown: DamageShare[] = [];
  for (const r of inPatch) {
    const augment = bySlug.get(r.augment_slug);
    const share = triple(r.share);
    if (!augment || !share || r.holders < MIN_DAMAGE_HOLDERS) continue;
    shown.push({ ...augment, holders: r.holders, share });
  }
  shown.sort((a, b) => b.share[1] - a.share[1]);
  return { rows: shown, hidden: inPatch.length - shown.length, holders: inPatch.reduce((n, r) => n + r.holders, 0) };
}

export type RecordEntry = { place: number; champion: Named | null; value: number; durationSeconds: number };
export type RecordBoard = { measure: RecordMeasure; outOf: number; entries: RecordEntry[] };

/** Top five per measure. A champion record whose champion is not in the catalog is dropped, not shown as a slug. */
export function recordBoards(rows: RecordRow[], patch: string, champions: Named[]): RecordBoard[] {
  const bySlug = new Map(champions.map((c) => [c.slug, c]));
  return RECORD_MEASURES.flatMap((measure) => {
    const inMeasure = rows.filter((r) => r.patch === patch && r.measure === measure).sort((a, b) => a.place - b.place);
    const entries = inMeasure.flatMap((r): RecordEntry[] => {
      if (r.champion_slug === null) return [{ place: r.place, champion: null, value: r.value, durationSeconds: r.duration_seconds }];
      const champion = bySlug.get(r.champion_slug);
      return champion ? [{ place: r.place, champion, value: r.value, durationSeconds: r.duration_seconds }] : [];
    });
    return entries.length ? [{ measure, outOf: inMeasure[0].out_of, entries }] : [];
  });
}
