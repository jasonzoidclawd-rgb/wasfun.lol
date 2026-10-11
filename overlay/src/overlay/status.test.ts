import { describe, expect, it } from "vitest";
import { diagnosticLines, statusLine, type StatusInput } from "./status";
import type { GameDetection } from "./types";

const detection = (overrides: Partial<GameDetection> = {}): GameDetection => ({
  client_found: true,
  phase: "inProgress",
  queue_id: 2400,
  is_mayhem: true,
  game_id: "1",
  ...overrides,
});

const base: StatusInput = {
  detection: detection(),
  windowState: { found: true, foreground: true },
  inFront: true,
  displayMode: "borderless",
  ocrReady: true,
  dataError: null,
  update: "idle",
};

describe("statusLine", () => {
  it("says the overlay is reading during a Mayhem game", () => {
    expect(statusLine(base)).toBe("Mayhem game · reading the augment screen");
  });

  it("explains when League is in the background", () => {
    expect(statusLine({ ...base, inFront: false })).toContain("shows when League is in front");
  });

  it("warns about Fullscreen, the one mode it cannot draw over", () => {
    expect(statusLine({ ...base, displayMode: "fullscreen" })).toContain("switch to Borderless");
    expect(statusLine({ ...base, displayMode: "windowed" })).not.toContain("Fullscreen");
    expect(statusLine({ ...base, displayMode: "unknown" })).not.toContain("Fullscreen");
  });

  it("names the blockers before anything else", () => {
    expect(statusLine({ ...base, update: "installing" })).toBe("Installing an update…");
    expect(statusLine({ ...base, dataError: "x" })).toBe("Overlay data failed to load");
    expect(statusLine({ ...base, ocrReady: false })).toContain("OCR language pack");
  });

  it("does not claim a blocker while the OCR check is still running", () => {
    expect(statusLine({ ...base, ocrReady: null })).toBe("Mayhem game · reading the augment screen");
  });

  it("tracks the client before and after a game", () => {
    expect(statusLine({ ...base, detection: null })).toBe("League is not running");
    expect(statusLine({ ...base, detection: detection({ client_found: false }) })).toBe(
      "League is not running",
    );
    expect(
      statusLine({ ...base, detection: detection({ phase: "lobby", is_mayhem: false, queue_id: 450 }) }),
    ).toBe("League is open · waiting for an ARAM: Mayhem game");
    expect(statusLine({ ...base, detection: detection({ phase: "champSelect" }) })).toBe(
      "Mayhem queue · waiting for the game to load",
    );
  });

  it("stays idle in other game modes", () => {
    expect(
      statusLine({ ...base, detection: detection({ is_mayhem: false, queue_id: 450 }) }),
    ).toBe("In a game that is not ARAM: Mayhem · idle");
  });
});

describe("diagnosticLines", () => {
  const input = {
    ...base,
    viewport: { width: 1280, height: 720, pixelRatio: 1.5 },
    live: { champion: "Garen", level: 7, is_dead: false, game_time: 600, game_mode: "KIWI" },
    championSlug: "garen",
    pendingLevel: 7,
    scanning: true,
    lastFrame: {
      read: [
        { text: "Sonic Boom", region_index: 0 },
        { text: "Goliath", region_index: 2 },
      ],
      matched: ["sonic-boom", "goliath"],
    },
  };

  it("reports the physical size the OCR crops are cut from", () => {
    const lines = diagnosticLines(input);
    expect(lines[0]).toContain("1920x1080 px");
    expect(lines.join("\n")).toContain("screen mode: borderless");
    expect(lines.join("\n")).toContain("Garen level 7 (garen)");
    expect(lines.join("\n")).toContain("due at level 7, scanning yes");
  });

  it("shows what each card slot read, including an empty slot", () => {
    const text = diagnosticLines(input).join("\n");
    expect(text).toContain('1: "Sonic Boom"  2: (nothing)  3: "Goliath"');
    expect(text).toContain("matched    sonic-boom, goliath");
  });

  it("copes with no data at all", () => {
    const lines = diagnosticLines({
      ...input,
      detection: null,
      windowState: null,
      live: null,
      championSlug: null,
      pendingLevel: null,
      scanning: false,
      lastFrame: null,
      displayMode: null,
      ocrReady: null,
      dataError: "boom",
    });
    const text = lines.join("\n");
    expect(text).toContain("no live data");
    expect(text).toContain("not due, scanning no");
    expect(text).toContain("card reading: checking");
    expect(text).toContain("(no pass yet)");
    expect(text).toContain("data error: boom");
  });
});
