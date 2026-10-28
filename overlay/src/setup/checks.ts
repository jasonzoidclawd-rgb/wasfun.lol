// What stops the overlay from working on this PC, from the facts the app
// already reads. Pure, so the setup guide and the overlay agree on it.

import type { Platform } from "../overlay/status";
import type { CardReading, DisplayMode } from "../overlay/types";

export type CheckId = "window-mode" | "ocr-language" | "screen-recording";

export interface SetupFacts {
  platform: Platform;
  displayMode: DisplayMode | null;
  cardReading: CardReading | null;
  /** macOS Screen Recording; null where there is no such permission. */
  captureAllowed: boolean | null;
}

export interface SetupCheck {
  id: CheckId;
  /** false: needs fixing. null: not known yet. */
  ok: boolean | null;
  /** ocr-language: the client's language (a site locale code) whose pack is needed; null: not known. */
  language: string | null;
}

/** The checks that apply on this platform, in the order to fix them. */
export function setupChecks(facts: SetupFacts): SetupCheck[] {
  const { platform, displayMode, cardReading, captureAllowed } = facts;
  const ocr: SetupCheck = {
    id: "ocr-language",
    ok: cardReading === null ? null : cardReading.state === "ready",
    language: cardReading?.game_language ?? null,
  };
  switch (platform) {
    case "windows":
      return [
        {
          id: "window-mode",
          // Only Fullscreen cannot be drawn over; an unreadable setting is not a fault.
          ok: displayMode === null || displayMode === "unknown" ? null : displayMode !== "fullscreen",
          language: null,
        },
        ocr,
      ];
    case "macos":
      return [{ id: "screen-recording", ok: captureAllowed, language: null }, ocr];
    default:
      return [];
  }
}

export const problemsOf = (checks: SetupCheck[]): SetupCheck[] =>
  checks.filter((check) => check.ok === false);

/** Names a set of problems, so the guide opens once per set, not once per look. */
export const problemKey = (problems: SetupCheck[]): string =>
  problems.map((check) => (check.language ? `${check.id}:${check.language}` : check.id)).join("|");
