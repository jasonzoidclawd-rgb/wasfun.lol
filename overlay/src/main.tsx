import React from "react";
import ReactDOM from "react-dom/client";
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
};
const root = (VIEWS[windowLabel()] ?? (() => import("./overlay/Overlay")))();

root.then(({ default: View }) => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <View />
    </React.StrictMode>,
  );
});
