// Plain-language status for the tray menu and the diagnostics panel. Pure.

import {
  isMayhemInProgress,
  isPlaying,
  type DetectedAugment,
  type DisplayMode,
  type GameDetection,
  type GameWindowState,
  type LivePlayerData,
} from "./types";

export type UpdateState = "idle" | "installing";

export interface StatusInput {
  detection: GameDetection | null;
  windowState: GameWindowState | null;
  /** League is the window in front right now. */
  inFront: boolean;
  displayMode: DisplayMode | null;
  /** null while the check is still running. */
  ocrReady: boolean | null;
  dataError: string | null;
  update: UpdateState;
}

/** One line for the tray menu: what the overlay is doing, or what blocks it. */
export function statusLine(input: StatusInput): string {
  if (input.update === "installing") return "Installing an update…";
  if (input.dataError) return "Overlay data failed to load";
  if (input.ocrReady === false) {
    return "Card reading unavailable: install a Windows OCR language pack";
  }

  const { detection } = input;
  if (!detection?.client_found) return "League is not running";

  if (isMayhemInProgress(detection)) {
    if (input.displayMode === "fullscreen") {
      return "Mayhem game · League is in Fullscreen, switch to Borderless to see grades";
    }
    return input.inFront
      ? "Mayhem game · reading the augment screen"
      : "Mayhem game · shows when League is in front";
  }
  if (isPlaying(detection)) return "In a game that is not ARAM: Mayhem · idle";

  return detection.is_mayhem
    ? "Mayhem queue · waiting for the game to load"
    : "League is open · waiting for an ARAM: Mayhem game";
}

export interface DiagnosticsInput extends StatusInput {
  /** Overlay window size in CSS pixels and the display's pixel ratio. */
  viewport: { width: number; height: number; pixelRatio: number };
  live: LivePlayerData | null;
  championSlug: string | null;
  pendingLevel: number | null;
  /** What the last OCR pass read, per card slot, and what it matched. */
  lastFrame: { read: DetectedAugment[]; matched: string[] } | null;
  scanning: boolean;
}

const yesNo = (value: boolean) => (value ? "yes" : "no");

/** The facts needed to tell, from one screenshot, why the overlay is not working. */
export function diagnosticLines(input: DiagnosticsInput): string[] {
  const { viewport, detection, windowState, live, lastFrame } = input;
  const physical = `${Math.round(viewport.width * viewport.pixelRatio)}x${Math.round(
    viewport.height * viewport.pixelRatio,
  )}`;

  const lines = [
    `overlay window ${physical} px (${viewport.width}x${viewport.height} css, ratio ${viewport.pixelRatio})`,
    `game window: ${windowState?.found ? "found" : "not found"}, in front ${yesNo(input.inFront)}`,
    `screen mode: ${input.displayMode ?? "unknown"}`,
    `client: ${detection?.client_found ? "found" : "not found"}, phase ${
      detection?.phase ?? "unknown"
    }, queue ${detection?.queue_id ?? "none"}`,
    `card reading: ${input.ocrReady === null ? "checking" : input.ocrReady ? "ready" : "unavailable"}`,
    `player: ${live ? `${live.champion} level ${live.level}` : "no live data"}${
      input.championSlug ? ` (${input.championSlug})` : ""
    }`,
    `augment screen: ${
      input.pendingLevel === null ? "not due" : `due at level ${input.pendingLevel}`
    }, scanning ${yesNo(input.scanning)}`,
  ];

  if (lastFrame) {
    const slots = [0, 1, 2].map((slot) => {
      const read = lastFrame.read.find((entry) => entry.region_index === slot)?.text;
      return `${slot + 1}: ${read ? `"${read}"` : "(nothing)"}`;
    });
    lines.push(`last read  ${slots.join("  ")}`);
    lines.push(`matched    ${lastFrame.matched.length ? lastFrame.matched.join(", ") : "(none)"}`);
  } else {
    lines.push("last read  (no pass yet)");
  }
  if (input.dataError) lines.push(`data error: ${input.dataError}`);
  return lines;
}
