import { invoke } from "@tauri-apps/api/core";
import { newIconCache, useClientIcons, type IconAnswer } from "./clientIcons";

/** Item icons answered for (or still owed), for the life of the window. */
export const itemIconCache = newIconCache<string>();

async function askItemIcon(id: string): Promise<IconAnswer> {
  const itemId = Number(id);
  if (!Number.isInteger(itemId) || itemId <= 0) return null;
  return invoke<string | null>("get_item_icon", { itemId });
}

/**
 * The items' shop icons from the League client (champion_icons.rs
 * get_item_icon), asked once per item id as the build card lists them and
 * again, after a pause, when the client could not answer (clientIcons.ts).
 * Until an icon arrives, or when the client has none, the card draws a plain tile.
 */
export function useItemIcons(ids: readonly string[]): ReadonlyMap<string, IconAnswer> {
  return useClientIcons(itemIconCache, ids, askItemIcon);
}
