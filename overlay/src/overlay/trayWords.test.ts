import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GUIDE_LANGUAGES } from "../setup/strings";
import { TRAY_WORDS } from "./trayWords";
import { STATUS_WORDS } from "./statusWords";
import { statusLine, type StatusInput } from "./status";
import { updateLine } from "./updateStatus";

// Owner ask 2026-12-12: the whole overlay follows the League client's language, in all 13.

describe("tray and status words in every language", () => {
  it("covers all 13 languages with every word filled", () => {
    for (const language of GUIDE_LANGUAGES) {
      const { menu, update } = TRAY_WORDS[language];
      for (const [key, word] of Object.entries(menu)) expect(word.trim(), `${language} menu.${key}`).not.toBe("");
      for (const [key, word] of Object.entries(update.reasons)) expect(word.trim(), `${language} reason ${key}`).not.toBe("");
      expect(menu.showOverlay, language).toContain("{key}");
      expect(menu.hideOverlay, language).toContain("{key}");
      expect(menu.hideKey, language).toContain("{key}");
      expect(menu.hideKey, language).toContain("{next}");
      expect(update.version("1.2.3"), language).toContain("1.2.3");
      expect(update.failed("16:05", "X"), language).toMatch(/16:05.*X|X.*16:05/);
      const words = STATUS_WORDS[language];
      for (const [key, word] of Object.entries(words)) {
        const text = typeof word === "function" ? (word as (a: never, b: never) => string)(3 as never, "x" as never) : word;
        expect(String(text).trim(), `${language} status.${key}`).not.toBe("");
      }
      expect(words.added(3), language).toContain("3");
      expect(words.needsPack("Klingon"), language).toContain("Klingon");
      expect(words.unsupported("it_IT"), language).toContain("it_IT");
    }
  });

  it("names exactly the fields tray.rs reads, so no menu line is left in English", () => {
    const rust = readFileSync(fileURLToPath(new URL("../../src-tauri/src/tray_labels.rs", import.meta.url)), "utf-8");
    const struct = rust.slice(rust.indexOf("pub struct TrayLabels {"), rust.indexOf("}", rust.indexOf("pub struct TrayLabels {")));
    const fields = [...struct.matchAll(/pub (\w+): String/g)].map(([, name]) =>
      name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase()),
    );
    expect(fields.length).toBeGreaterThan(10);
    expect(Object.keys(TRAY_WORDS.en.menu).sort()).toEqual(fields.sort());
    // tray.rs's own English default is the TS English, word for word.
    for (const [key, word] of Object.entries(TRAY_WORDS.en.menu)) expect(rust, key).toContain(`"${word}".into()`);
  });
});

describe("status and update lines in the client's language", () => {
  const detection = {
    client_found: true,
    phase: "inProgress",
    is_mayhem: true,
    queue_id: 2400,
  } as unknown as StatusInput["detection"];
  const base: StatusInput = {
    platform: "windows",
    captureAllowed: null,
    detection,
    windowState: null,
    inFront: true,
    displayMode: "borderless",
    ocrReady: true,
    dataError: null,
    update: "idle",
  };

  it("writes Korean for a Korean client and keeps English by default", () => {
    expect(statusLine(base)).toBe(STATUS_WORDS.en.reading);
    expect(statusLine(base, "ko")).toBe(STATUS_WORDS.ko.reading);
    expect(statusLine({ ...base, detection: null }, "ko")).toBe(STATUS_WORDS.ko.notRunning);
    expect(updateLine("0.3.21", { step: "checking" }, "ko")).toBe("버전 0.3.21 · 업데이트 확인 중…");
    expect(updateLine("0.3.21", { step: "failed", reason: "no connection", at: new Date(2026, 0, 1, 9, 5) }, "ko")).toContain(
      "연결 없음",
    );
  });
});
