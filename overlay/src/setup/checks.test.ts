import { describe, expect, it } from "vitest";
import type { CardReading } from "../overlay/types";
import { problemKey, problemsOf, setupChecks, type SetupFacts } from "./checks";

const reading = (state: CardReading["state"], language: string | null = "zh-TW"): CardReading => ({
  state,
  game_language: language,
  client_locale: language ? language.replace("-", "_") : null,
  installed: ["en-US"],
});

/** A client whose language the overlay has no card names for. */
const italian: CardReading = { state: "ready", game_language: null, client_locale: "it_IT", installed: ["it-IT"] };

const facts = (overrides: Partial<SetupFacts> = {}): SetupFacts => ({
  platform: "windows",
  displayMode: "borderless",
  cardReading: reading("ready"),
  captureAllowed: null,
  ...overrides,
});

describe("setupChecks for the other languages", () => {
  it("passes a client in one of the 13 languages", () => {
    for (const language of ["de", "pt-BR", "ru", "vi", "pl"]) {
      const checks = setupChecks(facts({ cardReading: reading("ready", language) }));
      expect(checks.every((check) => check.ok === true), language).toBe(true);
    }
  });

  it("names the pack to install for a language Windows has one for, and English for Vietnamese", () => {
    const ocr = (language: string) =>
      setupChecks(facts({ cardReading: reading("missing-language", language) })).find(
        (check) => check.id === "ocr-language",
      );
    expect(ocr("ru")).toEqual({ id: "ocr-language", ok: false, language: "ru" });
    expect(ocr("de")).toEqual({ id: "ocr-language", ok: false, language: "de" });
    expect(ocr("vi")).toEqual({ id: "ocr-language", ok: false, language: "en" });
  });
});

describe("setupChecks", () => {
  it("passes a Windows PC that is Borderless with the game's OCR pack", () => {
    const checks = setupChecks(facts());
    expect(checks.map((check) => [check.id, check.ok])).toEqual([
      ["window-mode", true],
      ["client-language", true],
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

  it("flags a League language the overlay cannot match, and names it", () => {
    const problems = problemsOf(setupChecks(facts({ cardReading: italian })));
    expect(problems).toEqual([{ id: "client-language", ok: false, language: "it_IT" }]);
    // A client language that cannot be read is not a fault.
    const unread = setupChecks(facts({ cardReading: { ...italian, client_locale: null } }));
    expect(problemsOf(unread)).toEqual([]);
  });

  it("does not guess before the card reader has answered", () => {
    const checks = setupChecks(facts({ cardReading: null }));
    expect(checks[1]).toEqual({ id: "client-language", ok: null, language: null });
    expect(checks[2]).toEqual({ id: "ocr-language", ok: null, language: null });
    expect(problemsOf(checks)).toEqual([]);
  });

  it("checks Screen Recording on a Mac, where Fullscreen is no problem", () => {
    const mac = setupChecks(facts({ platform: "macos", displayMode: "fullscreen", captureAllowed: false }));
    expect(mac.map((check) => check.id)).toEqual(["screen-recording", "client-language", "ocr-language"]);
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
    expect(problemKey(problemsOf(setupChecks(facts({ cardReading: italian }))))).toBe("client-language:it_IT");
    expect(problemKey(both)).toBe("window-mode|ocr-language:zh-TW");
    expect(problemKey(problemsOf(setupChecks(facts({ cardReading: reading("missing-language", "ja") }))))).toBe(
      "ocr-language:ja",
    );
  });
});
