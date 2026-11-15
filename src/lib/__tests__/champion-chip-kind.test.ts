/**
 * The kill-switch crawl lets chips marked data-grade-kind="champion" through
 * when augment statistics are off. That is only sound if those chips carry
 * champion letters: this pins where the marker may appear and where their
 * letters come from.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const ALLOWED = [
  "src/components/champions/ChampionsIndex.tsx",
  "src/components/champions/SwapCheck.tsx",
  "src/components/home/HomeSearch.tsx",
  "src/components/home/MovedSinceLastPatch.tsx",
  "src/components/member/ChampionHistoryLine.tsx",
  "src/components/member/FollowingCard.tsx",
];

describe("champion-kind letter chips", () => {
  test('only the champion surfaces use kind="champion"', () => {
    const using = files(path.join(process.cwd(), "src"))
      .filter((f) => /\.tsx$/.test(f) && readFileSync(f, "utf-8").includes('kind="champion"'))
      .map((f) => path.relative(process.cwd(), f))
      .sort();
    expect(using).toEqual([...ALLOWED].sort());
  });

  test("the pages feeding those chips take letters from loadChampionLetters, not the augment pack", () => {
    // Home's member Following card is the one page-level letter surface left.
    expect(readFileSync(path.join(process.cwd(), "src/app/[locale]/page.tsx"), "utf-8")).toContain("loadChampionLetters()");
  });

  test("Broadcast champion surfaces show the source's own tier, never an augment-derived grade", () => {
    // The redesign returns to the pre-v3 tier badges: the tier comes from the
    // public champion catalog, so it stays on with augment statistics off.
    const header = readFileSync(path.join(process.cwd(), "src/components/champions/ChampionHeader.tsx"), "utf-8");
    expect(header).toContain("<TierLabel tier={champ.tier}>");
    expect(header).not.toContain("LetterChip");
    expect(readFileSync(path.join(process.cwd(), "src/app/[locale]/champions/[slug]/champion-detail.tsx"), "utf-8")).not.toContain("LetterChip");
    for (const page of ["src/app/[locale]/champions/(list)/page.tsx", "src/components/champions/BroadcastTierList.tsx"]) {
      const source = readFileSync(path.join(process.cwd(), page), "utf-8");
      expect(source, page).not.toMatch(/loadScorePack|augment-stats-feed|LetterChip/);
    }
  });

  test("members' champion history grades champions' own win rates, never the augment pack", () => {
    const pack = readFileSync(path.join(process.cwd(), "src/lib/score/pack.ts"), "utf-8");
    const body = pack.slice(pack.indexOf("export function loadChampionHistory"));
    const fn = body.slice(0, body.indexOf("\n}\n") + 3);
    expect(fn).toContain("loadChampionLetters()");
    expect(fn).toContain("championLetters(");
    expect(fn).not.toContain("loadScorePack");
    expect(fn).not.toContain("augment-stats-feed");
  });
});
