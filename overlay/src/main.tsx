import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWindow } from "@tauri-apps/api/window";

// One bundle serves both windows: the transparent overlay over the game and
// the setup guide. Each loads only its own code and styles.
function windowLabel(): string {
  try {
    return getCurrentWindow().label;
  } catch {
    return "overlay"; // a plain browser, as in `vite dev`
  }
}

const root = windowLabel() === "setup" ? import("./setup/SetupGuide") : import("./overlay/Overlay");

root.then(({ default: View }) => {
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <View />
    </React.StrictMode>,
  );
});
