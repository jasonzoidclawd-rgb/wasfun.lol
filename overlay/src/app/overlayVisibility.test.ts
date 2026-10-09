import { describe, expect, it } from "vitest";
import type { GameDetection } from "./mainWindow";
import { deriveInGame, selectOverlayVisibility, statusDotTone } from "./overlayVisibility";

function detection(phase: GameDetection["phase"], is_mayhem = true): GameDetection {
  return { client_found: true, phase, queue_id: is_mayhem ? 3400 : 450, is_mayhem, game_id: "g" };
}

describe("overlay visibility", () => {
  it("in a game renders only dot, badges, HUD and coach", () => {
    for (const phase of ["champSelect", "gameStart", "inProgress", "reconnect"] as const) {
      expect(
        selectOverlayVisibility({ overlayEnabled: true, detection: detection(phase), localPhase: "idle" }),
      ).toEqual({
        inGame: true,
        statusDot: true,
        badges: true,
        hud: true,
        coach: true,
        calibration: false,
        diagnostics: false,
      });
    }
  });

  it("outside a game shows calibration and diagnostics, never game chrome", () => {
    const out = selectOverlayVisibility({ overlayEnabled: true, detection: detection("lobby"), localPhase: "in_game" });
    expect(out.inGame).toBe(false);
    expect(out.badges).toBe(false);
    expect(out.hud).toBe(false);
    expect(out.coach).toBe(false);
    expect(out.calibration).toBe(true);
    expect(out.diagnostics).toBe(true);
    expect(out.statusDot).toBe(true);
  });

  it("renders nothing but the status dot when the overlay is disabled", () => {
    for (const d of [detection("inProgress"), null]) {
      const out = selectOverlayVisibility({ overlayEnabled: false, detection: d, localPhase: "augment_selection" });
      expect(out.statusDot).toBe(true);
      expect([out.badges, out.hud, out.coach, out.calibration, out.diagnostics]).toEqual([false, false, false, false, false]);
    }
  });

  it("falls back to the local phase when detection is unavailable", () => {
    expect(deriveInGame(null, "in_game")).toBe(true);
    expect(deriveInGame(null, "augment_selection")).toBe(true);
    expect(deriveInGame(null, "client_found")).toBe(false);
    expect(deriveInGame(null, "idle")).toBe(false);
    // Detection wins over the local phase when present.
    expect(deriveInGame(detection("none"), "in_game")).toBe(false);
    expect(deriveInGame(detection("inProgress", false), "idle")).toBe(true);
    expect(selectOverlayVisibility({ overlayEnabled: null, detection: null, localPhase: "in_game" }).badges).toBe(true);
  });

  it("maps the status dot tone to the token palette roles", () => {
    expect(statusDotTone("augment_selection")).toBe("selection");
    expect(statusDotTone("in_game")).toBe("in-game");
    expect(statusDotTone("client_found")).toBe("waiting");
    expect(statusDotTone("idle")).toBe("disconnected");
  });
});
