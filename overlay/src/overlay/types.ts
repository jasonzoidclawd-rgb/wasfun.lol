// Shapes the Rust side sends. Field names are exactly what it serialises.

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

/** `game-detection` payload: what the League client says about the current game. */
export interface GameDetection {
  client_found: boolean;
  phase: GamePhase;
  queue_id: number | null;
  /** The queue record's `type` and `gameMode`, for the diagnostics panel. */
  queue_type: string | null;
  queue_mode: string | null;
  is_mayhem: boolean;
  game_id: string | null;
}

/**
 * Whether the card reader can read the language the client is set to:
 * `missing-language` means engines run but none reads that language.
 */
export interface CardReading {
  state: "ready" | "missing-language" | "unavailable";
  /** The client's language as a site locale code; null until known and for a language the overlay has no card names for. */
  game_language: string | null;
  /** The client's own language tag (de_DE); null when its settings cannot be read. */
  client_locale: string | null;
  /** The OCR languages Windows has installed; empty on macOS. */
  installed: string[];
}

/** `game-window` payload: the in-game window, from top-level window queries. */
export interface GameWindowState {
  found: boolean;
  foreground: boolean;
}

/** How League is set to display, read from its settings files. */
export type DisplayMode = "fullscreen" | "windowed" | "borderless" | "unknown";

/** One item the player holds, as the Live Client API lists it (`itemID`, `count`, `slot`). */
export interface LiveItem {
  id: number;
  count: number;
  slot: number;
}

/** Live Client API snapshot of the local player. */
export interface LivePlayerData {
  champion: string;
  /** Every name the game gave the champion, best first; `champion` is one of them. */
  champion_names?: string[];
  /** `rawChampionName` as the game sent it. */
  raw_champion?: string;
  level: number;
  is_dead: boolean;
  game_time: number;
  game_mode: string;
  /** Whole gold the player can spend now. */
  gold: number;
  items: LiveItem[];
}

/** One card-name crop read by OCR; `region_index` is the card slot, 0 to the scan's `card_count` less one. */
export interface DetectedAugment {
  text: string;
  region_index: number;
}

/** Where the time of one look went in the backend, in milliseconds. */
export interface ScanStages {
  /** Finding the game window. */
  window_ms: number;
  /** Getting the monitor list (kept for a few seconds, so mostly nothing). */
  monitors_ms: number;
  /** Copying the button's pixels and checking them. */
  button_ms: number;
  /** Copying the band of card names and cutting out the three names. */
  names_ms: number;
  /** Enlarging a name picture for the recognizer (the slowest of the cards read). */
  upscale_ms: number;
  /** Converting and recognizing a picture, without waiting for a recognizer (the slowest card). */
  read_ms: number;
  /** Cards whose picture was read before and not read again. */
  cards_remembered: number;
  /** The whole command in Rust, from finding the window to the answer. */
  total_ms: number;
}

/** One look at the screen: the pick button, and the card names when they were read. */
export interface PickScreenScan {
  button: boolean;
  cards: DetectedAugment[];
  /** Cards the screen offers: 3, or 4 when the four-card layout is on screen. */
  card_count: number;
  /** Time spent capturing the screen and reading the names. */
  capture_ms: number;
  ocr_ms: number;
  /** Of `ocr_ms`, the longest a card waited for its recognizer to be built (0 once they are kept ready). */
  engine_ms: number;
  stages: ScanStages;
}

export const GAME_DETECTION_EVENT = "game-detection";
export const GAME_WINDOW_EVENT = "game-window";
export const CHECK_FOR_UPDATES_EVENT = "check-for-updates";
export const TOGGLE_DIAGNOSTICS_EVENT = "toggle-diagnostics";
export const BUILD_CARD_MODE_EVENT = "build-card-mode";
export const ITEM_SETS_ENABLED_EVENT = "item-sets-enabled";

/** Phases in which the 3D game is running and the augment screens can appear. */
const PLAYING: ReadonlySet<GamePhase> = new Set<GamePhase>(["inProgress", "reconnect"]);

export function isPlaying(detection: GameDetection | null): boolean {
  return detection !== null && PLAYING.has(detection.phase);
}

/** An ARAM Mayhem game is running right now. */
export function isMayhemInProgress(detection: GameDetection | null): boolean {
  return detection !== null && detection.is_mayhem && isPlaying(detection);
}
