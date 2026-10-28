import { describe, expect, it } from "vitest";
import type { CardReading } from "../overlay/types";
import { problemKey, problemsOf, setupChecks, type SetupFacts } from "./checks";

const reading = (state: CardReading["state"], language: string | null = "zh-TW"): CardReading => ({
  state,
  game_language: language,
  installed: ["en-US"],
});

const facts = (overrides: Partial<SetupFacts> = {}): SetupFacts => ({
  platform: "windows",
  displayMode: "borderless",
  cardReading: reading("ready"),
  captureAllowed: null,
  ...overrides,
});

describe("setupChecks", () => {
  it("passes a Windows PC that is Borderless with the game's OCR pack", () => {
    const checks = setupChecks(facts());
    expect(checks.map((check) => [check.id, check.ok])).toEqual([
      ["window-mode", true],
      ["ocr-language", true],
    ]);
    expect(problemsOf(checks)).toEqual([]);
  });

  it("flags Fullscreen, but not Windowed and not a screen mode it cannot read", () => {
    expect(problemsOf(setupChecks(facts({ displayMode: "fullscreen" }))).map((c) => c.id)).toEqual([
      "window-mode",
    ]);
    expect(problemsOf(setupChecks(facts({ displayMode: "windowed" })))).toEqual([]);
    const unknown = setupChecks(facts({ displayMode: "unknown" }));
    expect(unknown[0].ok).toBeNull();
    expect(problemsOf(unknown)).toEqual([]);
    expect(setupChecks(facts({ displayMode: null }))[0].ok).toBeNull();
  });

  it("names the language whose pack is missing", () => {
    const problems = problemsOf(setupChecks(facts({ cardReading: reading("missing-language", "ko") })));
    expect(problems).toEqual([{ id: "ocr-language", ok: false, language: "ko" }]);
    const none = problemsOf(setupChecks(facts({ cardReading: reading("unavailable", null) })));
    expect(none[0].language).toBeNull();
  });

  it("does not guess before the card reader has answered", () => {
    const checks = setupChecks(facts({ cardReading: null }));
    expect(checks[1]).toEqual({ id: "ocr-language", ok: null, language: null });
    expect(problemsOf(checks)).toEqual([]);
  });

  it("checks Screen Recording on a Mac, where Fullscreen is no problem", () => {
    const mac = setupChecks(facts({ platform: "macos", displayMode: "fullscreen", captureAllowed: false }));
    expect(mac.map((check) => check.id)).toEqual(["screen-recording", "ocr-language"]);
    expect(problemsOf(mac).map((check) => check.id)).toEqual(["screen-recording"]);
    expect(problemsOf(setupChecks(facts({ platform: "macos", captureAllowed: true })))).toEqual([]);
  });

  it("has nothing to check elsewhere", () => {
    expect(setupChecks(facts({ platform: "other" }))).toEqual([]);
  });
});

describe("problemKey", () => {
  it("is empty without problems and distinguishes problem sets and languages", () => {
    expect(problemKey([])).toBe("");
    const fullscreen = problemsOf(setupChecks(facts({ displayMode: "fullscreen" })));
    const both = problemsOf(
      setupChecks(facts({ displayMode: "fullscreen", cardReading: reading("missing-language") })),
    );
    expect(problemKey(fullscreen)).toBe("window-mode");
    expect(problemKey(both)).toBe("window-mode|ocr-language:zh-TW");
    expect(problemKey(problemsOf(setupChecks(facts({ cardReading: reading("missing-language", "ja") }))))).toBe(
      "ocr-language:ja",
    );
  });
});
