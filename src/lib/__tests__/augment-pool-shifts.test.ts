import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { computePoolShifts, undocumentedShifts, type PresenceFeed } from "@/lib/augments/pool-shifts";

const feed = (patch: string, dataDate: string, ids: string[], provider = "aramkit"): PresenceFeed => ({
  patch,
  dataDate,
  provenance: { provider },
  rows: ids.map((augmentId) => ({ augmentId, availability: "live" })),
});

const STAYS = Array.from({ length: 20 }, (_, i) => `Stays${i}`);

/**
 * 26.22 (owner, 2026-11-12): twelve augments stopped appearing in games and six
 * started, kiwi.bin listed every one of them before and after, and Riot's notes
 * named only its two new augments. Whether an augment is in games is observable
 * in the statistics, so the patch page labels what the notes left out.
 */
describe("augments that joined or left games, by the statistics", () => {
  const before = feed("26.21", "2026-11-02", [...STAYS, "BurstingTeeth", "ARAM_Hellbent"]);

  test("compares the previous patch's last snapshot with the current feed", () => {
    const older = feed("26.21", "2026-10-24", [...STAYS, "BurstingTeeth", "ARAM_Hellbent", "LeftDuring2621"]);
    const now = feed("26.22", "2026-11-09", [...STAYS, "RISE", "Salvation"]);
    expect(computePoolShifts(now, [older, before, feed("26.22", "2026-11-06", [...STAYS, "RISE", "Salvation"])])).toEqual({
      patch: "26.22",
      comparedTo: "26.21",
      shifts: [
        { augmentId: "RISE", direction: "joined", timing: "patch" },
        { augmentId: "Salvation", direction: "joined", timing: "patch" },
        { augmentId: "ARAM_Hellbent", direction: "left", timing: "patch" },
        { augmentId: "BurstingTeeth", direction: "left", timing: "patch" },
      ],
    });
  });

  test("a shift after this patch's first snapshot is a hotfix", () => {
    // 26.22 ended without Tooth Fairy; 26.23 opened without it too, then it came back
    const ended = feed("26.22", "2026-11-16", [...STAYS, "ARAM_Hellbent"]);
    const first = feed("26.23", "2026-11-19", [...STAYS, "ARAM_Hellbent"]);
    const now = feed("26.23", "2026-11-24", [...STAYS, "BurstingTeeth"]);
    expect(computePoolShifts(now, [ended, first])?.shifts).toEqual([
      { augmentId: "BurstingTeeth", direction: "joined", timing: "hotfix" },
      { augmentId: "ARAM_Hellbent", direction: "left", timing: "hotfix" },
    ]);
    // with the patch itself: this patch's first snapshot already shows it
    const landed = feed("26.23", "2026-11-19", [...STAYS, "BurstingTeeth"]);
    expect(computePoolShifts(now, [ended, landed])?.shifts).toEqual([
      { augmentId: "BurstingTeeth", direction: "joined", timing: "patch" },
      { augmentId: "ARAM_Hellbent", direction: "left", timing: "patch" },
    ]);
  });

  test("a patch-day feed still filling up never says an augment left", () => {
    const thin = feed("26.22", "2026-11-05", ["Stays0", "RISE"]);
    expect(computePoolShifts(thin, [before])?.shifts).toEqual([{ augmentId: "RISE", direction: "joined", timing: "patch" }]);
  });

  test("nothing without an earlier patch from the same provider", () => {
    const now = feed("26.22", "2026-11-09", STAYS);
    expect(computePoolShifts(now, [])).toBeNull();
    expect(computePoolShifts(now, [feed("26.22", "2026-11-06", STAYS)])).toBeNull();
    expect(computePoolShifts(now, [feed("26.21", "2026-11-02", STAYS, "aramhex")])).toBeNull();
  });

  test("the page keeps only what Riot's notes do not list, for the patch the statistics measure", () => {
    const roster = [
      { slug: "rise", name: "RISE!", augmentId: "RISE", availability: { status: "confirmed_live" } },
      { slug: "salvation", name: "Salvation", augmentId: "Salvation", availability: { status: "confirmed_live" } },
      { slug: "tooth-fairy", name: "Tooth Fairy", augmentId: "BurstingTeeth", availability: { status: "disabled" } },
    ];
    const data = {
      patch: "26.22",
      comparedTo: "26.21",
      shifts: [
        { augmentId: "RISE", direction: "joined" as const, timing: "patch" as const },
        { augmentId: "Salvation", direction: "joined" as const, timing: "patch" as const },
        { augmentId: "BurstingTeeth", direction: "left" as const, timing: "patch" as const },
        { augmentId: "NotInRoster", direction: "left" as const, timing: "patch" as const },
      ],
    };
    const notes = { newAugments: [{ name: "RISE!", rarity: null }], removedAugments: [] } as never;
    expect(undocumentedShifts(data, notes, roster, "26.22").map((s) => s.slug)).toEqual(["salvation", "tooth-fairy"]);
    // the statistics are still the previous patch's: say nothing on the new patch's page
    expect(undocumentedShifts(data, notes, roster, "26.23")).toEqual([]);
  });

  test("every language labels it without claiming a removal, and the list renders it", () => {
    for (const locale of ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pl", "pt-BR", "ru", "tr", "vi"]) {
      const m = JSON.parse(readFileSync(path.join(process.cwd(), `messages/${locale}.json`), "utf8")).augList;
      for (const key of ["shiftBadge", "shiftJoined", "shiftLeft"]) expect(m[key], `${locale} augList.${key}`).toBeTruthy();
      expect(m.shiftJoined).toContain("{source}");
      expect(m.shiftLeft).toContain("{source}");
    }
    const zh = JSON.parse(readFileSync(path.join(process.cwd(), "messages/zh-TW.json"), "utf8")).augList;
    expect(zh.shiftBadge).toBe("暗改");
    expect(zh.shiftLeft).not.toContain("移除");
    const read = (f: string) => readFileSync(path.join(process.cwd(), f), "utf8");
    expect(read("src/app/[locale]/augments/(list)/page.tsx")).toContain("undocumentedShifts(loadPoolShifts(), riotLists, augments, patch)");
    expect(read("src/components/augments/BroadcastAugmentList.tsx")).toContain('t("shiftBadge")');
    // /patch-notes ships only public data (scripts/verify_public_bundle_boundary.py): the statistics never go there
    expect(read("src/app/[locale]/patch-notes/(list)/page.tsx")).not.toContain("pool-shifts");
  });
});
