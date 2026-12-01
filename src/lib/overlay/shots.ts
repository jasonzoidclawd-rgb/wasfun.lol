import { routing } from "@/i18n/routing";

/**
 * The overlay pictures in public/overlay/shots/, rendered by
 * overlay/scripts/render-shots.mjs from the overlay's real Badge component over
 * stand-in cards (no game art, sample numbers). Every page that shows one says
 * so (`overlay.shotCaption`).
 */
export const OVERLAY_SHOT_SIZE = { width: 1160, height: 840 } as const;

/** The three cards without the overlay: no text, one file for every language. */
export const OVERLAY_CARDS_SHOT = "/overlay/shots/cards.webp";

const FILES = { badges: "badges.webp", badge: "badge.webp", reroll: "reroll.mp4" } as const;

/** The middle card's badge alone, at twice the pixels: its zh-TW size; labels make it wider or narrower by language. */
export const OVERLAY_BADGE_SIZE = { width: 576, height: 198 } as const;

/** In `locale`'s language: the three badged cards, one badge close up, or the reroll clip. */
export function overlayShot(locale: string, kind: keyof typeof FILES): string {
  const folder = (routing.locales as readonly string[]).includes(locale) ? locale : routing.defaultLocale;
  return `/overlay/shots/${folder}/${FILES[kind]}`;
}

/**
 * A real in-game screenshot (public/overlay/real/): the augment pick with the
 * overlay's badge over each card, cut from the owner's 1920x1080 frame of
 * 2026-11-23 down to the three cards. Not rendered: unlike the pictures above it
 * is the game itself, so its badges carry real grades and rates. While augment
 * statistics are off (WASFUN_AUGMENT_STATS) pages show the copy with the three
 * badges covered instead.
 */
export const OVERLAY_REAL_SHOT = "/overlay/real/augment-pick-in-game.webp";
export const OVERLAY_REAL_SHOT_MASKED = "/overlay/real/augment-pick-in-game-masked.webp";
export const OVERLAY_REAL_SHOT_SIZE = { width: 1120, height: 705 } as const;
