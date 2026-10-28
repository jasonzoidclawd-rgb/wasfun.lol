import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";

// One bundle serves every window: the transparent overlay over the game, the
// setup guide and the game-sharing page. Each loads only its own code and styles.
function windowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "overlay"; // a plain browser, as in `vite dev`
  }
}

const label = windowLabel();
const root =
  label === "setup"
    ? import("./setup/SetupGuide")
    : label === "sharing"
      ? import("./sharing/Sharing")
      : import("./overlay/Overlay");

root.then(({ default: View }) => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <View />
    </React.StrictMode>,
  );
});
