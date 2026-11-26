import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { type BuildCardMode, buildCardMode } from "../model/buildCard";
import { BUILD_CARD_MODE_EVENT } from "./types";

/**
 * The player's tray choice for the in-game build card: read from the saved
 * settings at start (so a restart keeps it) and changed by the tray's event.
 * Until the settings answer, or if they cannot be read, it is `auto`.
 */
export function useBuildCardMode(): BuildCardMode {
  const [mode, setMode] = useState<BuildCardMode>("auto");
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    // An event that lands before the first read answers wins over the read.
    let heard = false;
    invoke<{ build_card?: unknown }>("get_settings")
      .then((settings) => {
        if (!disposed && !heard) setMode(buildCardMode(settings.build_card));
      })
      .catch(() => {});
    void listen<string>(BUILD_CARD_MODE_EVENT, (event) => {
      heard = true;
      setMode(buildCardMode(event.payload));
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  return mode;
}
