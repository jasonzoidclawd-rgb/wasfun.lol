import React from "react";
import ReactDOM from "react-dom/client";
import "./fonts.css";
import App from "./App";
import {
  CollectorConsentWindow,
  CollectorControlsWindow,
} from "./collector/CollectorStatus";
import {
  COLLECTOR_CONTROLS_WINDOW_LABEL,
  CONSENT_WINDOW_LABEL,
  currentWindowLabel,
} from "./collector/collectorWindows";
import { MainWindow } from "./app/MainWindowView";
import { PopupWindow } from "./app/PopupWindow";
import { POPUP_WINDOW_LABEL } from "./app/popup";

const MAIN_WINDOW_LABEL = "main";

function windowFromQuery(): string | null {
  try {
    return new URLSearchParams(window.location.search).get("window");
  } catch {
    return null;
  }
}

function Root() {
  const label = windowFromQuery() ?? currentWindowLabel();

  if (label === MAIN_WINDOW_LABEL) {
    return <MainWindow />;
  }

  if (label === POPUP_WINDOW_LABEL) {
    return <PopupWindow />;
  }

  if (label === CONSENT_WINDOW_LABEL) {
    return <CollectorConsentWindow />;
  }

  if (label === COLLECTOR_CONTROLS_WINDOW_LABEL) {
    return <CollectorControlsWindow />;
  }

  return <App />;
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
