// How the player's champion is played: its play styles (ARAMKit's build
// families with their share of the champion's games), which the champion
// select panel lists with each style's top build and the augments that build
// it (styleBuilds, ChampSelectPanel.tsx), and its key augments, each with the
// build of the games that held it, which go into the game's shop as one item
// set per augment (itemSet.ts). Pure.
//
// Single augments only: a champion's win rate with one augment is measured on
// every game that held it, while a two-augment pair's only counts games long
// enough for both picks, which lifts it (survivor bias, 2026-11-13), so pairs
// are never what picks the key augments.

import type { BuildFamily, ItemLocale, OverlayBuilds } from "./builds";
import type { AugmentRate } from "./reroll";

/** The most played augments listed, then the best by win rate not already among them. */
export const KEY_BY_PLAY = 3;
export const KEY_BY_WIN = 2;
/** An augment taken in less than this share of the champion's games is never listed as its best. */
export const KEY_MIN_PICK_RATE = 1;
/** A play style played in less than this share of the champion's games is left out (unless none reaches it). */
export const STYLE_MIN_PICK_RATE = 5;
const MAX_STYLES = 3;

export interface KeyAugment {
  slug: string;
  /** The champion's own win rate with the augment, percent. */
  wr: number;
  /** How often the champion takes it, percent. */
  pr: number | null;
  /** Listed as one of the most played, or as one of the best by win rate. */
  why: "played" | "best";
  /** The build of the games that held it; null when the site sends none for it. */
  build: BuildFamily | null;
}

/**
 * The champion's key augments: its KEY_BY_PLAY most played, then its KEY_BY_WIN
 * best by win rate among those taken in at least KEY_MIN_PICK_RATE percent of
 * its games. Only augments in `live` when it is given (the ones this patch
 * offers). The rates are the site's, already at its games floor.
 */
export function keyAugments(
  augments: Readonly<Record<string, AugmentRate>>,
  builds: OverlayBuilds | null,
  live: ReadonlySet<string> | null = null,
): KeyAugment[] {
  const rows = Object.entries(augments).filter(([slug]) => !live || live.size === 0 || live.has(slug));
  const played = rows
    .filter(([, rate]) => rate.pr !== null)
    .sort(([, a], [, b]) => (b.pr as number) - (a.pr as number) || b.wr - a.wr)
    .slice(0, KEY_BY_PLAY);
  const chosen = new Set(played.map(([slug]) => slug));
  const best = rows
    .filter(([slug, rate]) => !chosen.has(slug) && rate.pr !== null && rate.pr >= KEY_MIN_PICK_RATE)
    .sort(([, a], [, b]) => b.wr - a.wr || (b.pr as number) - (a.pr as number))
    .slice(0, KEY_BY_WIN);
  const make = (why: KeyAugment["why"]) => ([slug, rate]: [string, AugmentRate]): KeyAugment => ({
    slug,
    wr: rate.wr,
    pr: rate.pr,
    why,
    build: builds?.augments[slug] ?? null,
  });
  return [...played.map(make("played")), ...best.map(make("best"))];
}

export interface PlayStyle {
  key: string;
  name: string;
  /** Share of the champion's games, percent. */
  pr: number;
  wr: number;
}

/** The champion's play styles, most played first, in the player's language. */
export function playStyles(builds: OverlayBuilds | null, locale: ItemLocale): PlayStyle[] {
  if (!builds) return [];
  const byPlay = [...builds.families].sort((a, b) => b.pr - a.pr);
  const played = byPlay.filter((family) => family.pr >= STYLE_MIN_PICK_RATE);
  return (played.length ? played : byPlay.slice(0, 1)).slice(0, MAX_STYLES).map((family) => ({
    key: family.key,
    name: family.names[locale] ?? family.names.en ?? family.key,
    pr: family.pr,
    wr: family.wr,
  }));
}

/** The most taken augments listed under one play style, before its best by win rate. */
export const STYLE_AUGMENTS = 3;

/** An augment listed under a play style: one whose games built that style. */
export interface StyleAugment {
  slug: string;
  /** The champion's own win rate with the augment, percent. */
  wr: number;
  /** How often the champion takes it, percent. */
  pr: number;
  /** Listed as one of the most taken, or as the best by win rate after them. */
  why: "played" | "best";
}

/** A play style with its top build and the augments that lead into it. */
export interface StyleBuild extends PlayStyle {
  /** The style's most built core, in buy order; empty when it has none. */
  core: string[];
  /** That core's win rate, percent; null without one. */
  coreWr: number | null;
  /** The augments whose games built this style (their own build's family): the most taken, then the best by win rate. */
  augments: StyleAugment[];
}

/**
 * The champion's top build by play style (owner, 2026-11-16: "top builds by
 * play style based on augment"): each play style (playStyles) with its most
 * built core, the STYLE_AUGMENTS most taken augments whose own build (the
 * games that held them) is that style, then the best of the rest by win
 * rate. Only augments taken in at least KEY_MIN_PICK_RATE percent of the
 * champion's games, and only those in `live` when it is given. An augment
 * whose build is a style not listed is left out.
 */
export function styleBuilds(
  augments: Readonly<Record<string, AugmentRate>>,
  builds: OverlayBuilds | null,
  locale: ItemLocale,
  live: ReadonlySet<string> | null = null,
): StyleBuild[] {
  if (!builds) return [];
  const families = new Map(builds.families.map((family) => [family.key, family]));
  const rows = Object.entries(augments)
    .filter(([, rate]) => rate.pr !== null && rate.pr >= KEY_MIN_PICK_RATE)
    .filter(([slug]) => !live || live.size === 0 || live.has(slug));
  const row = (why: StyleAugment["why"]) => ([slug, rate]: [string, AugmentRate]): StyleAugment => ({
    slug,
    wr: rate.wr,
    pr: rate.pr as number,
    why,
  });
  return playStyles(builds, locale).map((style) => {
    const cores = families.get(style.key)?.cores ?? [];
    const core = cores.find((entry) => entry.mostPlayed) ?? cores[0] ?? null;
    const own = rows.filter(([slug]) => builds.augments[slug]?.key === style.key);
    const played = [...own]
      .sort(([, a], [, b]) => (b.pr as number) - (a.pr as number) || b.wr - a.wr)
      .slice(0, STYLE_AUGMENTS);
    const best = own
      .filter((entry) => !played.includes(entry))
      .sort(([, a], [, b]) => b.wr - a.wr || (b.pr as number) - (a.pr as number))
      .slice(0, 1);
    return {
      ...style,
      core: core?.order ?? [],
      coreWr: core?.wr ?? null,
      augments: [...played.map(row("played")), ...best.map(row("best"))],
    };
  });
}
