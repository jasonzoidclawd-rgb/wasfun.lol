import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { useLatest } from "./hooks";
import type { UpdateState } from "./status";
import { CHECK_FOR_UPDATES_EVENT } from "./types";

const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const RETRY_WHEN_BUSY_MS = 30_000;

/**
 * Keeps the app current without a window: checks shortly after launch, every
 * few hours and when the tray asks, and installs once no game is running. The
 * installer restarts the app.
 */
export function useSelfUpdate(gameRunning: boolean): UpdateState {
  const [state, setState] = useState<UpdateState>("idle");
  const gameRunningRef = useLatest(gameRunning);

  useEffect(() => {
    let cancelled = false;
    let busy = false;

    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        const update = await check();
        if (!update || cancelled) return;
        // Never replace the app under a running game.
        while (gameRunningRef.current) {
          await new Promise((resolve) => setTimeout(resolve, RETRY_WHEN_BUSY_MS));
          if (cancelled) return;
        }
        setState("installing");
        await update.downloadAndInstall();
        await relaunch();
      } catch {
        // Offline, no release yet, or a signature problem: try again later.
      } finally {
        busy = false;
        if (!cancelled) setState("idle");
      }
    };

    const first = setTimeout(run, FIRST_CHECK_MS);
    const every = setInterval(run, CHECK_EVERY_MS);
    let unlisten: (() => void) | undefined;
    listen(CHECK_FOR_UPDATES_EVENT, () => void run())
      .then((stop) => {
        if (cancelled) stop();
        else unlisten = stop;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(every);
      unlisten?.();
    };
  }, [gameRunningRef]);

  return state;
}
