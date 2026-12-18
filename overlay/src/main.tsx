import React from "react";
import ReactDOM from "react-dom/client";
import { RequireCurrentVersion } from "./overlay/RequireCurrentVersion";
import { getCurrentWindow } from "@tauri-apps/api/window";

// One bundle serves every window: the transparent overlay over the game, the
// champion select panel over the League client, the setup guide and the
// game-sharing page. Each loads only its own code and styles.
function windowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "overlay"; // a plain browser, as in `vite dev`
  }
}

const VIEWS: Record<string, () => Promise<{ default: React.ComponentType }>> = {
  setup: () => import("./setup/SetupGuide"),
  champselect: () => import("./champselect/ChampSelectPanel"),
  sharing: () => import("./sharing/Sharing"),
  gamecard: () => import("./gamecard/GameCard"),
};
// The overlay and the champion select panel stay empty until the player
// accepts the game-sharing terms (sharing/RequireTerms).
const GATED = new Set(["overlay", "champselect"]);
const label = windowLabel();
const root = (VIEWS[label] ?? (() => import("./overlay/Overlay")))();

Promise.all([root, import("./sharing/RequireTerms")]).then(([{ default: View }, { RequireTerms }]) => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <RequireCurrentVersion>
      {GATED.has(label) || !(label in VIEWS) ? (
        <RequireTerms>
          <View />
        </RequireTerms>
      ) : (
        <View />
      )}
      </RequireCurrentVersion>
    </React.StrictMode>,
  );
});
