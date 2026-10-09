import { isGamePhase, type GameDetection } from "./mainWindow";

/** Legacy in-overlay phase derived from the Live Client API poll. */
export type LocalPhase = "idle" | "client_found" | "in_game" | "augment_selection";

export interface OverlayVisibilityInput {
  /** settings.overlay_enabled; null when settings are unavailable (treated as on). */
  overlayEnabled: boolean | null;
  /** Latest `game-detection` payload; null when detection is unavailable. */
  detection: GameDetection | null;
  /** Fallback when detection is unavailable. */
  localPhase: LocalPhase;
}

export interface OverlayVisibility {
  inGame: boolean;
  statusDot: boolean;
  badges: boolean;
  hud: boolean;
  coach: boolean;
  calibration: boolean;
  /** data-error / OCR / member-error text, only outside a game. */
  diagnostics: boolean;
}

export function deriveInGame(detection: GameDetection | null, localPhase: LocalPhase): boolean {
  if (detection) return isGamePhase(detection.phase);
  return localPhase === "in_game" || localPhase === "augment_selection";
}

export function selectOverlayVisibility({
  overlayEnabled,
  detection,
  localPhase,
}: OverlayVisibilityInput): OverlayVisibility {
  const inGame = deriveInGame(detection, localPhase);
  const enabled = overlayEnabled !== false;
  if (!enabled) {
    return {
      inGame,
      statusDot: true,
      badges: false,
      hud: false,
      coach: false,
      calibration: false,
      diagnostics: false,
    };
  }
  return {
    inGame,
    statusDot: true,
    badges: inGame,
    hud: inGame,
    coach: inGame,
    calibration: !inGame,
    diagnostics: !inGame,
  };
}

export type StatusDotTone = "selection" | "in-game" | "waiting" | "disconnected";

export function statusDotTone(localPhase: LocalPhase): StatusDotTone {
  switch (localPhase) {
    case "augment_selection":
      return "selection";
    case "in_game":
      return "in-game";
    case "client_found":
      return "waiting";
    default:
      return "disconnected";
  }
}
