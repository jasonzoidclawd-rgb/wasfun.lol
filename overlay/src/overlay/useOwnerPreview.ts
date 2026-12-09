import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

/**
 * The owner's test switch (settings.rs `owner_preview`): set by hand in
 * settings.json, read once at start, off until the settings answer and for
 * every other player. Owner decision 2026-12-09: the offer odds are his alone
 * until he says they are ready.
 */
export function useOwnerPreview(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let disposed = false;
    invoke<{ owner_preview?: unknown }>("get_settings")
      .then((settings) => {
        if (!disposed) setOn(settings.owner_preview === true);
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, []);
  return on;
}
