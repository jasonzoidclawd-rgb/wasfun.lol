import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");

/**
 * 26.23 (Riot's notes 2026-11-17, CommunityDragon 16.22 → 16.23): Group Hug's minimum
 * range moved 500 → 600 and Riot's Mayhem section never names it; Fire Fox's damage
 * formula moved under a bug fix about its tooltips. The patch page already prints
 * the file numbers; the label says what Riot's article did and did not say.
 */
describe("augment file changes Riot's notes left out", () => {
  test("every language has both labels, and neither claims a buff, a nerf or a removal", () => {
    for (const locale of ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pl", "pt-BR", "ru", "tr", "vi"]) {
      const m = JSON.parse(read(`messages/${locale}.json`)).patchNotes;
      for (const key of ["riotNotListed", "riotBugfixOnly"]) {
        expect(m[key], `${locale} patchNotes.${key}`).toBeTruthy();
        expect(m[key]).toContain("Riot");
      }
    }
    const zh = JSON.parse(read("messages/zh-TW.json")).patchNotes;
    expect(zh.riotNotListed).toBe("Riot 公告沒寫");
    for (const word of ["加強", "削弱", "移除", "暗改"]) expect(zh.riotNotListed + zh.riotBugfixOnly).not.toContain(word);
  });

  test("the card renders the label the export wrote, and only that field", () => {
    const card = read("src/components/patch-notes/PatchCard.tsx");
    expect(card).toContain('change.riotNotes === "bugfix" ? "riotBugfixOnly" : "riotNotListed"');
    expect(read("src/lib/types.ts")).toContain('riotNotes?: "not-listed" | "bugfix";');
    expect(read("scripts/export_public_catalog.py")).toContain(
      'riot_notes=riot_status_index(read_optional_json(internal_dir / "undocumented-changes.json"))',
    );
  });
});
