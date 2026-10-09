import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { errorMessage, type UpdateAction } from "./mainWindow";

export type Dispatch = (action: UpdateAction) => void;

/** Check for an update; resolves to the Update handle when one is available. */
export async function runUpdateCheck(dispatch: Dispatch) {
  dispatch({ type: "check" });
  try {
    const update = await check();
    if (update) {
      dispatch({ type: "available", version: update.version });
      return update;
    }
    dispatch({ type: "up-to-date" });
    return null;
  } catch (error) {
    dispatch({ type: "error", message: errorMessage(error, "check failed") });
    return null;
  }
}

export async function installUpdate(
  update: Awaited<ReturnType<typeof check>>,
  dispatch: Dispatch,
) {
  if (!update) return;
  dispatch({ type: "install" });
  try {
    await update.downloadAndInstall((event) => {
      switch (event.event) {
        case "Started":
          dispatch({ type: "download-started", total: event.data.contentLength ?? null });
          break;
        case "Progress":
          dispatch({ type: "download-progress", chunk: event.data.chunkLength });
          break;
        case "Finished":
          dispatch({ type: "download-finished" });
          break;
      }
    });
    await relaunch();
  } catch (error) {
    dispatch({ type: "error", message: errorMessage(error, "install failed") });
  }
}
