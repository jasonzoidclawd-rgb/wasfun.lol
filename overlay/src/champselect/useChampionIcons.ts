import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/** Icons already answered for (a `data:` URL, or null when the client had none), for the life of the window. */
const known = new Map<number, string | null>();

/**
 * The champions' portraits from the League client (champion_icons.rs), asked
 * once per champion as they appear in champion select. Until an icon arrives,
 * or when the client has none, the panel draws a plain tile.
 */
export function useChampionIcons(ids: readonly number[]): ReadonlyMap<number, string | null> {
  const [icons, setIcons] = useState<ReadonlyMap<number, string | null>>(() => new Map(known));
  const key = [...new Set(ids)].sort((a, b) => a - b).join(",");

  useEffect(() => {
    const missing = key ? key.split(",").map(Number).filter((id) => !known.has(id)) : [];
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async (id) => {
        try {
          known.set(id, (await invoke<string | null>("get_champion_icon", { championId: id })) ?? null);
        } catch {
          // The client is between states; asked again when the champion next appears.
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
