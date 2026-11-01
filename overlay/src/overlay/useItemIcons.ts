import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Icons already answered for (a `data:` URL, or null when the client had none), for the life of the window. */
const known = new Map<string, string | null>();

/**
 * The items' shop icons from the League client (champion_icons.rs
 * get_item_icon), asked once per item id as the build card lists them. Until
 * an icon arrives, or when the client has none, the card draws a plain tile.
 */
export function useItemIcons(ids: readonly string[]): ReadonlyMap<string, string | null> {
  const [icons, setIcons] = useState<ReadonlyMap<string, string | null>>(() => new Map(known));
  const key = [...new Set(ids)].sort().join(",");

  useEffect(() => {
    const missing = key ? key.split(",").filter((id) => !known.has(id)) : [];
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async (id) => {
        const itemId = Number(id);
        if (!Number.isInteger(itemId) || itemId <= 0) {
          known.set(id, null);
          return;
        }
        try {
          known.set(id, (await invoke<string | null>("get_item_icon", { itemId })) ?? null);
        } catch {
          // The client is between states; asked again when the item next appears.
        }
      }),
    ).then(() => {
      if (!cancelled) setIcons(new Map(known));
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return icons;
}
