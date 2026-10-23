import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { patchLocaleChain } from "@/i18n/locales";
import { pickMetricText } from "@/lib/patch-notes/locale-text";
import type { PatchLocale } from "@/lib/types";

const description = {
  label: "description",
  before: "22 Lethality",
  after: "18 Lethality",
  byLocale: { "zh-tw": { before: "22 致命穿透", after: "18 致命穿透" } },
} as const;

const chain = (locale: string) => patchLocaleChain(locale) as PatchLocale[];

describe("pickMetricText", () => {
  it("reads a text change in the reader's own language when the files have it", () => {
    expect(pickMetricText(description, chain("zh-TW"))).toEqual({
      before: "22 致命穿透",
      after: "18 致命穿透",
      language: "reader",
    });
  });

  it("takes a fallback language before English", () => {
    const simplified = { ...description, byLocale: { "zh-cn": { before: "22 致命穿透", after: "18 致命穿透" } } };
    expect(pickMetricText(simplified, chain("zh-TW")).language).toBe("reader");
    expect(pickMetricText(simplified, chain("zh-TW")).after).toBe("18 致命穿透");
  });

  it("folds English-only wording away for a reader of another language", () => {
    const result = pickMetricText(description, chain("de"));
    expect(result).toEqual({ before: "22 Lethality", after: "18 Lethality", language: "english-only" });
  });

  it("prints a number change as it is, in every language", () => {
    const cost = { label: "cost", before: "1000", after: "1100" };
    expect(pickMetricText(cost, chain("ja")).language).toBe("reader");
  });

  it("prints English text to an English reader", () => {
    expect(pickMetricText(description, chain("en")).language).toBe("reader");
    expect(pickMetricText(description, chain("en")).after).toBe("18 Lethality");
  });

  it("ignores a language entry with an empty side", () => {
    const empty = { ...description, byLocale: { "zh-tw": { before: "", after: "18" } } };
    expect(pickMetricText(empty, chain("zh-TW")).language).toBe("english-only");
  });

  it("has the fold's label in every page language", () => {
    for (const file of ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pt-BR", "ru", "tr", "vi", "pl"]) {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${file}.json`), "utf8"));
      expect(messages.patchNotes.textEnglishOnly, file).toBeTruthy();
      expect(messages.patchNotes.showEnglishText, file).toBeTruthy();
    }
  });
});
