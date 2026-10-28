import { describe, expect, test } from "vitest";
import { leadLanguageName, pickMayhemLead } from "@/lib/patch-notes/mayhem-lead";
import type { PatchMayhemNotes } from "@/lib/types";

const notes = (lead?: Record<string, string>): PatchMayhemNotes => ({
  source: "riot-notes",
  headliners: [],
  newAugments: [],
  removedAugments: [],
  counts: { headliners: 0, newAugments: 0, removedAugments: 0, newByRarity: {} },
  ...(lead ? { lead } : {}),
});

describe("pickMayhemLead", () => {
  test("the reader's own language wins and is marked native", () => {
    const picked = pickMayhemLead(notes({ en: "English.", "zh-tw": "繁中。" }), "zh-TW");

    expect(picked).toEqual({ text: "繁中。", patchLocale: "zh-tw", native: true });
  });

  test("a language without an article falls back to English and says so", () => {
    const picked = pickMayhemLead(notes({ en: "English.", "ja-jp": "日本語。" }), "ko");

    expect(picked).toEqual({ text: "English.", patchLocale: "en", native: false });
  });

  test("Simplified Chinese readers get English, since Riot has no Simplified article to quote", () => {
    const picked = pickMayhemLead(notes({ en: "English.", "zh-tw": "繁中。" }), "zh-CN");

    // zh-CN's own chain is zh-cn then English (Riot has no zh-cn article), so English wins unless zh-cn exists.
    expect(picked?.patchLocale).toBe("en");
    expect(picked?.native).toBe(false);
  });

  test("English readers get the English passage as native", () => {
    expect(pickMayhemLead(notes({ en: "English." }), "en")).toEqual({
      text: "English.",
      patchLocale: "en",
      native: true,
    });
  });

  test("an unknown locale reads English", () => {
    expect(pickMayhemLead(notes({ en: "English." }), "xx")?.patchLocale).toBe("en");
  });

  test("no lead, a blank lead or no notes gives nothing", () => {
    expect(pickMayhemLead(notes(), "en")).toBeNull();
    expect(pickMayhemLead(notes({ en: "   " }), "en")).toBeNull();
    expect(pickMayhemLead(undefined, "en")).toBeNull();
    expect(pickMayhemLead(null, "en")).toBeNull();
  });
});

describe("leadLanguageName", () => {
  test("names the passage's language in the reader's language", () => {
    expect(leadLanguageName("en", "de")).toBe("Englisch");
    expect(leadLanguageName("zh-tw", "en")).toMatch(/Chinese/);
  });

  test("a code the runtime cannot name is returned as is", () => {
    expect(leadLanguageName("not a code", "en")).toBe("not a code");
  });
});
