import { describe, expect, it } from "vitest";
import {
  POPUP_AUTO_CLOSE_MS,
  POPUP_WINDOW_OPTIONS,
  popupPosition,
  shouldOpenPopup,
} from "./popup";

const on = { show_popup_on_detection: true };
const off = { show_popup_on_detection: false };
const mayhem = (phase: string, game_id: string | null = "g1") => ({
  phase: phase as "champSelect",
  is_mayhem: true,
  game_id,
});

describe("shouldOpenPopup", () => {
  it("opens for a new Mayhem game in a starting phase when the setting is on", () => {
    for (const phase of ["champSelect", "gameStart", "inProgress"]) {
      expect(shouldOpenPopup({ settings: on, detection: mayhem(phase), lastGameId: null })).toBe(true);
    }
  });

  it("never re-opens for the same game id", () => {
    expect(shouldOpenPopup({ settings: on, detection: mayhem("inProgress", "g1"), lastGameId: "g1" })).toBe(false);
    expect(shouldOpenPopup({ settings: on, detection: mayhem("inProgress", "g2"), lastGameId: "g1" })).toBe(true);
  });

  it("stays closed when the setting is off, settings are unknown, or the game is not Mayhem", () => {
    expect(shouldOpenPopup({ settings: off, detection: mayhem("champSelect"), lastGameId: null })).toBe(false);
    expect(shouldOpenPopup({ settings: null, detection: mayhem("champSelect"), lastGameId: null })).toBe(false);
    expect(
      shouldOpenPopup({ settings: on, detection: { ...mayhem("champSelect"), is_mayhem: false }, lastGameId: null }),
    ).toBe(false);
    expect(shouldOpenPopup({ settings: on, detection: null, lastGameId: null })).toBe(false);
  });

  it("ignores non-starting phases", () => {
    for (const phase of ["none", "lobby", "matchmaking", "readyCheck", "reconnect", "endOfGame"]) {
      expect(shouldOpenPopup({ settings: on, detection: mayhem(phase), lastGameId: null })).toBe(false);
    }
  });
});

describe("popup window", () => {
  it("is a small undecorated always-on-top window", () => {
    expect(POPUP_WINDOW_OPTIONS.width).toBe(320);
    expect(POPUP_WINDOW_OPTIONS.height).toBe(96);
    expect(POPUP_WINDOW_OPTIONS.decorations).toBe(false);
    expect(POPUP_WINDOW_OPTIONS.alwaysOnTop).toBe(true);
    expect(POPUP_WINDOW_OPTIONS.focus).toBe(false);
    expect(POPUP_WINDOW_OPTIONS.url).toBe("/?window=popup");
    expect(POPUP_AUTO_CLOSE_MS).toBe(8_000);
  });

  it("positions bottom-right of the monitor in logical pixels", () => {
    const monitor = { position: { x: 0, y: 0 }, size: { width: 3840, height: 2160 }, scaleFactor: 2 };
    expect(popupPosition(monitor)).toEqual({ x: 1920 - 320 - 16, y: 1080 - 96 - 16 });
    const second = { position: { x: 1920, y: 0 }, size: { width: 1920, height: 1080 }, scaleFactor: 1 };
    expect(popupPosition(second)).toEqual({ x: 1920 + 1920 - 336, y: 1080 - 112 });
  });

  it("falls back to center when the monitor is unknown", () => {
    expect(popupPosition(null)).toBeNull();
    expect(popupPosition({ position: { x: 0, y: 0 }, size: { width: 1, height: 1 }, scaleFactor: 0 })).toBeNull();
  });
});
