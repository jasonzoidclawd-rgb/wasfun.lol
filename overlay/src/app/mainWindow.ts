// Pure helpers for the main app window (`?window=main`). Rust payloads use
// snake_case field names exactly as the backend serialises them.

export interface AppInfo {
  version: string;
  api_base: string;
}

export interface AppSettings {
  show_popup_on_detection: boolean;
  overlay_enabled: boolean;
  auto_check_updates: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  show_popup_on_detection: true,
  overlay_enabled: true,
  auto_check_updates: true,
};

export type GamePhase =
  | "none"
  | "lobby"
  | "matchmaking"
  | "readyCheck"
  | "champSelect"
  | "gameStart"
  | "inProgress"
  | "reconnect"
  | "waitingForStats"
  | "preEndOfGame"
  | "endOfGame"
  | "unknown";

export interface GameDetection {
  client_found: boolean;
  phase: GamePhase;
  queue_id: number | null;
  is_mayhem: boolean;
  game_id: string | null;
}

export const GAME_DETECTION_EVENT = "game-detection";
export const DETECTED_MAYHEM_GAME_EVENT = "mayhem-game-detected";
export const CHECK_FOR_UPDATES_EVENT = "check-for-updates";
/** Frontend-only event: the main window saved settings; other windows reload. */
export const SETTINGS_CHANGED_EVENT = "settings-changed";

export const GAME_PHASES: ReadonlySet<GamePhase> = new Set<GamePhase>([
  "champSelect",
  "gameStart",
  "inProgress",
  "reconnect",
]);

export function isGamePhase(phase: GamePhase | string | null | undefined): boolean {
  return phase !== null && phase !== undefined && GAME_PHASES.has(phase as GamePhase);
}

const PHASE_LABELS: Record<GamePhase, string> = {
  none: "none",
  lobby: "lobby",
  matchmaking: "in queue",
  readyCheck: "ready check",
  champSelect: "champion select",
  gameStart: "loading",
  inProgress: "in progress",
  reconnect: "reconnecting",
  waitingForStats: "waiting for stats",
  preEndOfGame: "ending",
  endOfGame: "ended",
  unknown: "unknown",
};

export function phaseLabel(phase: GamePhase): string {
  return PHASE_LABELS[phase] ?? "unknown";
}

export type StatusTone = "ok" | "accent" | "muted" | "warn" | "error";

export interface StatusLine {
  text: string;
  tone: StatusTone;
}

export function clientStatus(detection: GameDetection | null): StatusLine {
  if (!detection) return { text: "Checking…", tone: "muted" };
  return detection.client_found
    ? { text: "Found", tone: "ok" }
    : { text: "Not found", tone: "muted" };
}

export function gameStatus(detection: GameDetection | null): StatusLine {
  if (!detection || !detection.client_found) return { text: "None", tone: "muted" };
  if (detection.phase === "none" || detection.phase === "unknown") {
    return { text: "None", tone: "muted" };
  }
  if (detection.is_mayhem) {
    return { text: `Mayhem detected · ${phaseLabel(detection.phase)}`, tone: "accent" };
  }
  if (detection.phase === "lobby" || detection.phase === "matchmaking" || detection.phase === "readyCheck") {
    return { text: `Client · ${phaseLabel(detection.phase)}`, tone: "muted" };
  }
  return { text: `Other mode · ${phaseLabel(detection.phase)}`, tone: "muted" };
}

export type DisplayMode = "fullscreen" | "windowed" | "borderless" | "unknown";

/** How League is set to display; Fullscreen is the one mode the overlay may not show in. */
export function displayModeStatus(mode: DisplayMode | null): StatusLine {
  switch (mode) {
    case "borderless":
      return { text: "Borderless · overlay shows on the game", tone: "ok" };
    case "windowed":
      return { text: "Windowed · overlay shows on the game", tone: "ok" };
    case "fullscreen":
      return {
        text: "Fullscreen · if grades don't show, switch League to Borderless",
        tone: "warn",
      };
    case "unknown":
      return { text: "Not detected", tone: "muted" };
    default:
      return { text: "Checking…", tone: "muted" };
  }
}

export function overlayStatus(
  settings: AppSettings | null,
  detection: GameDetection | null,
): StatusLine {
  if (!settings) return { text: "Checking…", tone: "muted" };
  if (!settings.overlay_enabled) return { text: "Off", tone: "muted" };
  if (detection && detection.is_mayhem && isGamePhase(detection.phase)) {
    return { text: "On · grades active", tone: "ok" };
  }
  return { text: "On · waiting for a Mayhem game", tone: "muted" };
}

export interface CollectorLike {
  consent: "pending" | "accepted" | "declined";
  paused: boolean;
  activeGame: boolean;
  exportedToday: number;
  dailyLimit: number;
}

export function collectorStatus(status: CollectorLike | null): StatusLine {
  if (!status) return { text: "Checking…", tone: "muted" };
  if (status.consent === "pending") return { text: "Consent pending", tone: "muted" };
  if (status.consent === "declined") return { text: "Declined", tone: "error" };
  if (status.activeGame) return { text: "Paused in active game", tone: "muted" };
  return status.paused
    ? { text: "Paused", tone: "muted" }
    : { text: "Collecting", tone: "ok" };
}

export function exportedTodayText(status: CollectorLike | null): string {
  if (!status || status.consent !== "accepted") return "";
  return `${status.exportedToday}/${status.dailyLimit} exported today`;
}

// ─── Update state ───

export type UpdateState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "up-to-date" }
  | { status: "available"; version: string }
  | { status: "downloading"; version: string; downloaded: number; total: number | null }
  | { status: "installing"; version: string }
  | { status: "error"; message: string };

export type UpdateAction =
  | { type: "check" }
  | { type: "up-to-date" }
  | { type: "available"; version: string }
  | { type: "install" }
  | { type: "download-started"; total: number | null }
  | { type: "download-progress"; chunk: number }
  | { type: "download-finished" }
  | { type: "error"; message: string };

export const INITIAL_UPDATE_STATE: UpdateState = { status: "idle" };

export function updateReducer(state: UpdateState, action: UpdateAction): UpdateState {
  switch (action.type) {
    case "check":
      // Never interrupt a download/install already running.
      if (state.status === "downloading" || state.status === "installing") return state;
      return { status: "checking" };
    case "up-to-date":
      return state.status === "checking" ? { status: "up-to-date" } : state;
    case "available":
      return state.status === "checking" ? { status: "available", version: action.version } : state;
    case "install":
      if (state.status !== "available") return state;
      return { status: "downloading", version: state.version, downloaded: 0, total: null };
    case "download-started":
      if (state.status !== "downloading") return state;
      return { ...state, total: action.total };
    case "download-progress":
      if (state.status !== "downloading") return state;
      return { ...state, downloaded: state.downloaded + action.chunk };
    case "download-finished":
      if (state.status !== "downloading") return state;
      return { status: "installing", version: state.version };
    case "error":
      return { status: "error", message: action.message };
  }
}

export function updateStateText(state: UpdateState): string {
  switch (state.status) {
    case "idle":
      return "";
    case "checking":
      return "Checking…";
    case "up-to-date":
      return "Up to date";
    case "available":
      return `Update ${state.version} available`;
    case "downloading": {
      if (state.total && state.total > 0) {
        const pct = Math.min(100, Math.round((state.downloaded / state.total) * 100));
        return `Downloading ${state.version} · ${pct}%`;
      }
      return `Downloading ${state.version}…`;
    }
    case "installing":
      return `Installing ${state.version} · restarting`;
    case "error":
      return `Update failed: ${state.message}`;
  }
}

export function updateBusy(state: UpdateState): boolean {
  return (
    state.status === "checking" ||
    state.status === "downloading" ||
    state.status === "installing"
  );
}

export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error) return error;
  return fallback;
}
