import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { addedRecently, recentAugmentGroups } from "@/lib/augments/recent";

const live = { status: "confirmed_live" };
const added = (patch: string, status = live) => ({ availability: status, flags: { lifecycle_event: "added", lifecycle_patch: patch } });
const read = (p: string) => readFileSync(p, "utf8");

describe("addedRecently", () => {
  test("counts the current release and the two before it", () => {
    expect(addedRecently(added("26.23"), "26.23")).toBe("26.23");
    expect(addedRecently(added("26.21"), "26.23")).toBe("26.21");
    expect(addedRecently(added("26.21.1"), "26.23.2")).toBe("26.21");
    expect(addedRecently(added("26.20"), "26.23")).toBeNull();
  });

  test("crosses the year: 26.24 is followed by 27.1", () => {
    expect(addedRecently(added("26.23"), "27.1")).toBe("26.23");
    expect(addedRecently(added("26.22"), "27.1")).toBeNull();
  });

  test("only live augments the catalog dates as added; never a guess", () => {
    expect(addedRecently(added("26.23", { status: "disabled" }), "26.23")).toBeNull();
    expect(addedRecently({ availability: live, flags: { lifecycle_event: "changed", lifecycle_patch: "26.23" } }, "26.23")).toBeNull();
    expect(addedRecently({ availability: live }, "26.23")).toBeNull();
    expect(addedRecently(added("26.23"), null)).toBeNull();
  });
});

test("groups come newest release first, ordered inside by the caller", () => {
  const rows = [
    { slug: "a", pr: 1, ...added("26.21") },
    { slug: "b", pr: 9, ...added("26.23") },
    { slug: "c", pr: 5, ...added("26.21") },
    { slug: "d", pr: 7, ...added("26.19") },
  ];
  const groups = recentAugmentGroups(rows, "26.23", (x, y) => y.pr - x.pr);
  expect(groups.map((g) => [g.patch, g.augments.map((a) => a.slug)])).toEqual([
    ["26.23", ["b"]],
    ["26.21", ["c", "a"]],
  ]);
});

// Jason, Nov 24 2026: the English Weapon of Destiny page "is not optimized": on a 1280px laptop the stat box
// dropped under the title, and the right column held only the grade, so the first screen showed neither how
// the augment works nor what to build. Searchers ask both (Search Console, Nov 2026).
describe("augment page layout", () => {
  const page = read("src/app/[locale]/augments/[slug]/page.tsx");

  test("key points, then who takes it and their builds, come before the effect text and the long lists", () => {
    const guide = page.indexOf("<AugmentGuide");
    const builds = page.indexOf("<AugmentChampionBuilds compact");
    expect(guide).toBeGreaterThan(-1);
    expect(guide).toBeLessThan(page.indexOf('aria-labelledby="augment-pick-advice"'));
    expect(page.indexOf('aria-labelledby="augment-pick-advice"')).toBeLessThan(builds);
    expect(builds).toBeLessThan(page.indexOf('aria-labelledby="augment-effect"'));
    expect(builds).toBeLessThan(page.search(/<AugmentChampions\s/));
    // builds appear once: not repeated in the lists below
    expect(page.match(/<AugmentChampionBuilds/g)).toHaveLength(1);
  });

  test("laptop widths keep two columns, and the stat box keeps its right edge", () => {
    expect(page).toContain("lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]");
    expect(page).toContain("md:grid-cols-[minmax(0,1fr)_auto]");
  });

  test("a recently added augment says so in its hero, and the list and home lead with the new ones", () => {
    expect(page).toContain("addedRecently(augment, clocks.structuralPatch)");
    expect(page).toContain('t("newSince", { patch: addedIn })');
    expect(read("src/app/[locale]/augments/(list)/page.tsx")).toContain("featured={<NewAugments");
    expect(read("src/app/[locale]/page.tsx")).toContain("<NewAugments groups={newGroups}");
  });
});
