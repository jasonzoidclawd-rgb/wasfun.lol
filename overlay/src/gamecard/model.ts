import type { OverlayData } from "../overlay/data";
import { displayName } from "../model/names";
import { cardTier, tierLetter, type TierLetter } from "../model/presentation";
import type { ChampionRates } from "../model/reroll";

/** The player's last finished game as collector.rs reports it (`get_last_game`). */
export interface LastGame {
  gameId: string;
  championSlug: string;
  won: boolean;
  augmentSlugs: string[];
}

export interface CardRow {
  slug: string;
  name: string;
  tier: TierLetter | null;
  /** The champion's own win rate with the augment, percent; null without ARAMKit's number. */
  winRate: number | null;
}

export interface CardModel {
  champion: string;
  won: boolean;
  rows: CardRow[];
  /** True when a number on the card came from wasfun.lol's ARAMKit data. */
  showSource: boolean;
}

/**
 * The card for one finished game: what the player already saw (champion,
 * result, the augments they took, in the client's slot order), graded for
 * that champion by the rates the site serves. Nothing here is invented: a
 * missing number stays null and the card leaves it out.
 */
export function buildCardModel(
  game: LastGame,
  data: OverlayData,
  rates: ChampionRates | null,
  language: string,
): CardModel {
  const champion = data.champions.find((row) => row.slug === game.championSlug);
  const bundled = new Map(data.augments.map((row) => [row.slug, row]));
  const fromSite = new Map((rates?.live ?? []).map((row) => [row.slug, row.names[0]]));
  const rows = game.augmentSlugs.map((slug): CardRow => {
    const row = bundled.get(slug);
    return {
      slug,
      name: row ? displayName(row, language) : (fromSite.get(slug) ?? slug),
      tier: tierLetter(rates?.tiers?.[slug]) ?? cardTier(data.tiers, game.championSlug, slug),
      winRate: rates?.augments[slug]?.wr ?? null,
    };
  });
  const fromRates = rows.some((row) => row.winRate !== null) || (rates?.tiers != null && rows.some((row) => row.tier !== null));
  return {
    champion: champion ? displayName(champion, language) : game.championSlug,
    won: game.won,
    rows,
    showSource: fromRates,
  };
}

/** A percentage with one decimal, in the language's own number style. */
export function formatRate(percent: number, language: string): string {
  const number = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(percent);
  return language === "fr" ? `${number} %` : `${number}%`;
}
