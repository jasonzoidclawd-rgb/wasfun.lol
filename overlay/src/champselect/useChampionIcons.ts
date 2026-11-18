import { invoke } from "@tauri-apps/api/core";
import { newIconCache, useClientIcons, type IconAnswer } from "../overlay/clientIcons";

/** Portraits answered for (or still owed), for the life of the window. */
const championIconCache = newIconCache<number>();

const askChampionIcon = (championId: number): Promise<IconAnswer> =>
  invoke<string | null>("get_champion_icon", { championId });

/**
 * The champions' portraits from the League client (champion_icons.rs), asked
 * once per champion as they appear in champion select and again, after a
 * pause, when the client could not answer. Until an icon arrives, or when
 * the client has none, the panel draws a plain tile.
 */
export function useChampionIcons(ids: readonly number[]): ReadonlyMap<number, IconAnswer> {
  return useClientIcons(championIconCache, ids, askChampionIcon);
}
