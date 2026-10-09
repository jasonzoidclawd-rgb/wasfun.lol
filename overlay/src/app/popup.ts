import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { currentMonitor } from "@tauri-apps/api/window";
import { isGamePhase, type AppSettings, type GameDetection } from "./mainWindow";

export const POPUP_WINDOW_LABEL = "popup";
export const POPUP_WIDTH = 320;
export const POPUP_HEIGHT = 96;
export const POPUP_MARGIN = 16;
export const POPUP_AUTO_CLOSE_MS = 8_000;

export const POPUP_WINDOW_OPTIONS = {
  url: "/?window=popup",
  title: "wasfun.lol",
  width: POPUP_WIDTH,
  height: POPUP_HEIGHT,
  resizable: false,
  decorations: false,
  transparent: false,
  fullscreen: false,
  alwaysOnTop: true,
  skipTaskbar: true,
  focus: false,
  focusable: true,
  visible: true,
  shadow: true,
} as const;

/** Phases in which a Mayhem game is considered started for the popup. */
export const POPUP_PHASES = new Set(["champSelect", "gameStart", "inProgress"]);

export interface ShouldOpenPopupInput {
  settings: Pick<AppSettings, "show_popup_on_detection"> | null;
  detection: Pick<GameDetection, "phase" | "is_mayhem" | "game_id"> | null;
  /** game_id of the last game a popup was shown for. */
  lastGameId: string | null;
}

export function shouldOpenPopup({ settings, detection, lastGameId }: ShouldOpenPopupInput): boolean {
  if (!settings?.show_popup_on_detection) return false;
  if (!detection || !detection.is_mayhem) return false;
  if (!POPUP_PHASES.has(detection.phase) || !isGamePhase(detection.phase)) return false;
  if (detection.game_id !== null && detection.game_id === lastGameId) return false;
  return true;
}

export interface MonitorLike {
  position: { x: number; y: number };
  size: { width: number; height: number };
  scaleFactor: number;
}

/** Logical bottom-right position for the popup on the given monitor. */
export function popupPosition(
  monitor: MonitorLike | null,
  size: { width: number; height: number } = { width: POPUP_WIDTH, height: POPUP_HEIGHT },
  margin = POPUP_MARGIN,
): { x: number; y: number } | null {
  if (!monitor || monitor.scaleFactor <= 0) return null;
  const scale = monitor.scaleFactor;
  const left = monitor.position.x / scale;
  const top = monitor.position.y / scale;
  const width = monitor.size.width / scale;
  const height = monitor.size.height / scale;
  return {
    x: Math.round(left + width - size.width - margin),
    y: Math.round(top + height - size.height - margin),
  };
}

let popupCreatePending = false;

export async function openPopupWindow(): Promise<void> {
  if (popupCreatePending) return;
  if (await WebviewWindow.getByLabel(POPUP_WINDOW_LABEL)) return;
  popupCreatePending = true;
  try {
    const monitor = await currentMonitor().catch(() => null);
    const position = popupPosition(monitor);
    const options = position
      ? { ...POPUP_WINDOW_OPTIONS, x: position.x, y: position.y }
      : { ...POPUP_WINDOW_OPTIONS, center: true };
    const window = new WebviewWindow(POPUP_WINDOW_LABEL, options);
    await Promise.race([
      window.once("tauri://created", () => {}),
      window.once("tauri://error", () => {}),
    ]);
  } finally {
    popupCreatePending = false;
  }
}
