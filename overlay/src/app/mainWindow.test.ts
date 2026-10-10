import { describe, expect, it } from "vitest";
import {
  INITIAL_UPDATE_STATE,
  clientStatus,
  collectorStatus,
  displayModeStatus,
  exportedTodayText,
  gameStatus,
  isGamePhase,
  overlayStatus,
  updateBusy,
  updateReducer,
  updateStateText,
  type GameDetection,
  type UpdateAction,
  type UpdateState,
} from "./mainWindow";

function detection(partial: Partial<GameDetection> = {}): GameDetection {
  return {
    client_found: true,
    phase: "none",
    queue_id: null,
    is_mayhem: false,
    game_id: null,
    ...partial,
  };
}

const settingsOn = { show_popup_on_detection: true, overlay_enabled: true, auto_check_updates: true };

describe("status text derivation", () => {
  it("reports the League client", () => {
    expect(clientStatus(null).text).toBe("Checking…");
    expect(clientStatus(detection({ client_found: false }))).toEqual({ text: "Not found", tone: "muted" });
    expect(clientStatus(detection())).toEqual({ text: "Found", tone: "ok" });
  });

  it("reports the game: none / Mayhem with phase / other mode", () => {
    expect(gameStatus(null).text).toBe("None");
    expect(gameStatus(detection({ client_found: false, phase: "inProgress" })).text).toBe("None");
    expect(gameStatus(detection()).text).toBe("None");
    expect(gameStatus(detection({ phase: "champSelect", is_mayhem: true, queue_id: 3400 }))).toEqual({
      text: "Mayhem detected · champion select",
      tone: "accent",
    });
    expect(gameStatus(detection({ phase: "inProgress", queue_id: 450 }))).toEqual({
      text: "Other mode · in progress",
      tone: "muted",
    });
    expect(gameStatus(detection({ phase: "lobby" })).text).toBe("Client · lobby");
  });

  it("reports the overlay state from settings and detection", () => {
    expect(overlayStatus(null, null).text).toBe("Checking…");
    expect(overlayStatus({ ...settingsOn, overlay_enabled: false }, null).text).toBe("Off");
    expect(overlayStatus(settingsOn, detection()).text).toBe("On · waiting for a Mayhem game");
    expect(overlayStatus(settingsOn, detection({ is_mayhem: true, phase: "inProgress" }))).toEqual({
      text: "On · grades active",
      tone: "ok",
    });
    // Non-Mayhem game in progress is not "active".
    expect(overlayStatus(settingsOn, detection({ phase: "inProgress" })).tone).toBe("muted");
  });

  it("classifies game phases", () => {
    for (const phase of ["champSelect", "gameStart", "inProgress", "reconnect"]) {
      expect(isGamePhase(phase)).toBe(true);
    }
    for (const phase of ["none", "lobby", "matchmaking", "readyCheck", "endOfGame", "unknown", null, undefined]) {
      expect(isGamePhase(phase)).toBe(false);
    }
  });

  it("reports collector state and exports", () => {
    const base = { consent: "accepted" as const, paused: false, activeGame: false, exportedToday: 12, dailyLimit: 100 };
    expect(collectorStatus(null).text).toBe("Checking…");
    expect(collectorStatus({ ...base, consent: "pending" }).text).toBe("Consent pending");
    expect(collectorStatus({ ...base, consent: "declined" }).tone).toBe("error");
    expect(collectorStatus(base)).toEqual({ text: "Collecting", tone: "ok" });
    expect(collectorStatus({ ...base, paused: true }).text).toBe("Paused");
    expect(collectorStatus({ ...base, activeGame: true }).text).toBe("Paused in active game");
    expect(exportedTodayText(base)).toBe("12/100 exported today");
    expect(exportedTodayText({ ...base, consent: "declined" })).toBe("");
  });
});

function run(actions: UpdateAction[], from: UpdateState = INITIAL_UPDATE_STATE): UpdateState {
  return actions.reduce(updateReducer, from);
}

describe("update state reducer", () => {
  it("walks check → up to date", () => {
    expect(run([{ type: "check" }])).toEqual({ status: "checking" });
    const state = run([{ type: "check" }, { type: "up-to-date" }]);
    expect(state).toEqual({ status: "up-to-date" });
    expect(updateStateText(state)).toBe("Up to date");
    expect(updateBusy(state)).toBe(false);
  });

  it("walks check → available → install → progress → installing", () => {
    let state = run([{ type: "check" }, { type: "available", version: "0.3.0" }]);
    expect(updateStateText(state)).toBe("Update 0.3.0 available");
    state = updateReducer(state, { type: "install" });
    expect(state).toEqual({ status: "downloading", version: "0.3.0", downloaded: 0, total: null });
    expect(updateStateText(state)).toBe("Downloading 0.3.0…");
    state = run(
      [{ type: "download-started", total: 200 }, { type: "download-progress", chunk: 50 }, { type: "download-progress", chunk: 50 }],
      state,
    );
    expect(updateStateText(state)).toBe("Downloading 0.3.0 · 50%");
    expect(updateBusy(state)).toBe(true);
    state = updateReducer(state, { type: "download-finished" });
    expect(state).toEqual({ status: "installing", version: "0.3.0" });
    expect(updateBusy(state)).toBe(true);
  });

  it("does not let a tray check interrupt a download, and ignores stray results", () => {
    const downloading: UpdateState = { status: "downloading", version: "1.0.0", downloaded: 1, total: 2 };
    expect(updateReducer(downloading, { type: "check" })).toBe(downloading);
    expect(updateReducer({ status: "idle" }, { type: "up-to-date" })).toEqual({ status: "idle" });
    expect(updateReducer({ status: "idle" }, { type: "install" })).toEqual({ status: "idle" });
    expect(updateReducer({ status: "up-to-date" }, { type: "download-progress", chunk: 5 })).toEqual({ status: "up-to-date" });
  });

  it("surfaces errors and lets a new check recover", () => {
    const failed = run([{ type: "check" }, { type: "error", message: "offline" }]);
    expect(updateStateText(failed)).toBe("Update failed: offline");
    expect(updateBusy(failed)).toBe(false);
    expect(updateReducer(failed, { type: "check" })).toEqual({ status: "checking" });
  });
});

describe("display mode status", () => {
  it("is quiet until the mode is known", () => {
    expect(displayModeStatus(null)).toEqual({ text: "Checking…", tone: "muted" });
    expect(displayModeStatus("unknown")).toEqual({ text: "Not detected", tone: "muted" });
  });

  it("says the overlay shows in Borderless and Windowed", () => {
    expect(displayModeStatus("borderless").tone).toBe("ok");
    expect(displayModeStatus("windowed").tone).toBe("ok");
  });

  it("warns, without blocking, for Fullscreen", () => {
    const line = displayModeStatus("fullscreen");
    expect(line.tone).toBe("warn");
    expect(line.text).toContain("Borderless");
  });
});
