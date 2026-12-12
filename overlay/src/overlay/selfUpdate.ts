import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { useLatest } from "./hooks";
import { CHECK_FOR_UPDATES_EVENT } from "./types";
import { downloadPercent, failureReason, updateLine, type UpdateProgress } from "./updateStatus";
import type { GuideLanguage } from "../setup/strings";

const FIRST_CHECK_MS = 15_000;
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const RETRY_WHEN_BUSY_MS = 30_000;

/**
 * Keeps the app current without a window: checks shortly after launch, every
 * few hours and when the tray asks, and installs once no game is running. The
 * installer restarts the app. Every step is written to the tray's update line
 * (tray.rs), so a check from the tray always answers. A test build (no
 * release key) cannot use the updater: its line names the latest release,
 * and a check asked from the tray installs that release over it
 * (release_install.rs), again only once no game is running.
 */
export function useSelfUpdate(gameRunning: boolean, language: GuideLanguage = "en"): UpdateProgress {
  const [progress, setProgress] = useState<UpdateProgress>({ step: "idle" });
  const [version, setVersion] = useState<string | null>(null);
  const gameRunningRef = useLatest(gameRunning);

  useEffect(() => {
    getVersion().then(setVersion, () => {});
  }, []);

  const line = updateLine(version, progress, language);
  useEffect(() => {
    invoke("set_update_status", { text: line }).catch(() => {});
  }, [line]);

  useEffect(() => {
    let cancelled = false;
    let busy = false;
    const show = (next: UpdateProgress) => {
      if (!cancelled) setProgress(next);
    };

    const waitForNoGame = async (version: string) => {
      // Never replace the app under a running game.
      while (gameRunningRef.current) {
        show({ step: "waiting", version });
        await new Promise((resolve) => setTimeout(resolve, RETRY_WHEN_BUSY_MS));
        if (cancelled) return false;
      }
      return true;
    };

    const run = async (askedFromTray = false) => {
      if (busy) return;
      busy = true;
      try {
        // Store installs are updated by the Microsoft Store; a local build has no release key.
        const source = await invoke<string>("update_source").catch(() => "release");
        if (source === "store") {
          show({ step: "store" });
          return;
        }
        if (source === "local") {
          const latest = await invoke<{ version: string }>("latest_release").catch(() => null);
          if (!askedFromTray) {
            show({ step: "local-build", release: latest?.version ?? null });
            return;
          }
          if (!latest) throw new Error("Could not fetch a valid release JSON from the remote");
          if (!(await waitForNoGame(latest.version))) return;
          show({ step: "installing", version: latest.version });
          // Leaves the app on success; a failure comes back as the error.
          await invoke("install_release");
          return;
        }
        show({ step: "checking" });
        const update = await check();
        if (!update) {
          show({ step: "current", at: new Date() });
          return;
        }
        if (cancelled) return;
        if (!(await waitForNoGame(update.version))) return;
        let total: number | undefined;
        let received = 0;
        let shown: number | null = null;
        show({ step: "downloading", version: update.version, percent: null });
        await update.downloadAndInstall((event) => {
          if (event.event === "Started") total = event.data.contentLength;
          if (event.event === "Progress") {
            received += event.data.chunkLength;
            const percent = downloadPercent(received, total);
            if (percent === shown) return;
            shown = percent;
            show({ step: "downloading", version: update.version, percent });
          }
          if (event.event === "Finished") show({ step: "installing", version: update.version });
        });
        await relaunch();
      } catch (error) {
        // Offline, no release for this computer yet, or a signature problem:
        // said in the tray, and tried again at the next check.
        show({ step: "failed", reason: failureReason(error), at: new Date() });
      } finally {
        busy = false;
      }
    };

    const first = setTimeout(run, FIRST_CHECK_MS);
    const every = setInterval(run, CHECK_EVERY_MS);
    let unlisten: (() => void) | undefined;
    listen(CHECK_FOR_UPDATES_EVENT, () => void run(true))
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

  return progress;
}
