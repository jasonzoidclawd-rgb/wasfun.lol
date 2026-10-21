import { describe, expect, it } from "vitest";
import {
  authoredStrings,
  checkFresh,
  checkRenderReport,
  checkShape,
  lintCopy,
  summarize,
  verifyFacts,
  type RenderReport,
} from "../../../scripts/shorts/qa";
import type { Storyboard } from "../../../scripts/shorts/storyboards";

const END = {
  type: "end" as const,
  dur: 3,
  kicker: "wasfun.lol",
  line: "ARAM Mayhem patch data in 5 languages",
  cta: "wasfun.lol",
  disclaimer: "wasfun.lol isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games.",
};

const sb = (over: Partial<Storyboard> = {}): Storyboard => ({
  locale: "en",
  htmlLang: "en",
  fps: 30,
  id: "augment:test",
  scenes: [
    {
      type: "hero",
      dur: 2.4,
      kicker: "Mayhem augment",
      art: { kind: "aug", id: "Test", url: null, alt: "Test" },
      rarity: "gold",
      lines: ["What does", "Test", "do?"],
      chips: [{ text: "Gold", tone: "gold" }],
    },
    {
      type: "explain",
      dur: 9,
      kicker: "Mayhem augment",
      art: { kind: "aug", id: "Test", url: null, alt: "Test" },
      rarity: "gold",
      name: "Test",
      chips: [],
      label: "What it does",
      beats: [{ runs: [{ text: "You take 25% more damage and heal for " }, { text: "10", num: true }], at: 0.5 }],
    },
    END,
  ],
  ...over,
});

describe("lintCopy", () => {
  it("passes our own clean copy and leaves quoted game text alone", () => {
    // The quoted text says "take", which is a game verb, not our advice.
    expect(lintCopy(sb())).toEqual([]);
  });

  it.each([
    ["win rate"],
    ["Best augment"],
    ["Pick this one"],
    ["S tier pick"],
    ["You should take it"],
    ["Free for members"],
    ["Riot approved"],
    ["勝率最高"],
    ["必選增幅"],
    ["승률 1위"],
    ["12 new augments"],
    ["New augments: 14"],
  ])("rejects authored copy %s", (text) => {
    const board = sb();
    const hero = board.scenes[0];
    if (hero.type !== "hero") throw new Error("hero");
    hero.lines = [text];
    const findings = lintCopy(board);
    expect(findings.length).toBeGreaterThan(0);
    expect(findings[0]).toMatchObject({ severity: "error", check: "copy", scene: 0 });
  });

  it("exempts the closing disclaimer, which must say 'endorsed'", () => {
    expect(lintCopy(sb()).some((f) => f.scene === 2)).toBe(false);
  });
});

describe("authoredStrings", () => {
  it("collects our words, not the quoted game text or the disclaimer", () => {
    const strings = authoredStrings(sb());
    expect(strings.map((s) => s.text)).toContain("What it does");
    expect(strings.map((s) => s.text).join(" ")).not.toMatch(/take 25%/);
    expect(strings.map((s) => s.text).join(" ")).not.toMatch(/endorsed/);
  });
});

describe("verifyFacts", () => {
  const board = sb({
    facts: [{ source: { file: "public/data/augments.json", key: "test", field: "wikiDescription" }, value: "You take 25% more damage." }],
  });

  it("passes when the data still says exactly what the clip quotes", () => {
    const read = () => ({ augments: [{ slug: "test", wikiDescription: "You take 25% more damage." }] });
    expect(verifyFacts(board, read)).toEqual([]);
  });

  it("fails when the data changed after planning", () => {
    const read = () => ({ augments: [{ slug: "test", wikiDescription: "You take 20% more damage." }] });
    expect(verifyFacts(board, read)[0]).toMatchObject({ severity: "error", check: "facts" });
  });

  it("fails when the row is gone, and when there are no facts at all", () => {
    expect(verifyFacts(board, () => ({ augments: [] }))[0]).toMatchObject({ severity: "error", check: "facts" });
    expect(verifyFacts(sb(), () => ({}))[0]).toMatchObject({ severity: "error", check: "facts", message: expect.stringContaining("no source") });
  });
});

describe("checkFresh", () => {
  it("passes when re-planning gives the same scenes", () => {
    expect(checkFresh(sb(), sb())).toEqual([]);
  });

  it("fails when the data moved or the candidate is blocked now", () => {
    const moved = sb();
    moved.scenes[1].dur = 10;
    expect(checkFresh(sb(), moved)[0]).toMatchObject({ severity: "error", check: "fresh" });
    expect(checkFresh(sb(), null)[0]).toMatchObject({ severity: "error", check: "fresh" });
  });
});

describe("checkShape", () => {
  it("accepts a clip inside the duration range", () => {
    expect(checkShape(sb())).toEqual([]);
  });

  it("flags a clip that is too short or too long", () => {
    const short = sb();
    short.scenes[1].dur = 1;
    expect(checkShape(short)[0]).toMatchObject({ severity: "error", check: "shape" });
    const long = sb();
    long.scenes[1].dur = 40;
    expect(checkShape(long)[0]).toMatchObject({ severity: "error", check: "shape" });
  });

  it("warns when the reading scene has no counted figure, so nothing moves once the text is read", () => {
    const stage = (count: boolean): Storyboard => {
      const board = sb();
      board.scenes[1] = {
        type: "stage",
        dur: 9,
        kicker: "Mayhem augment",
        art: { kind: "aug", id: "Test", url: null, alt: "Test" },
        rarity: "gold",
        name: "Test",
        chips: [],
        color: "#ffd700",
        lines: [{ runs: [{ text: "You take " }, { text: "25%", num: true, count }, { text: " more damage." }], at: 0.5, read: 6 }],
      };
      return board;
    };
    expect(checkShape(stage(false))).toEqual([expect.objectContaining({ severity: "warn", check: "motion" })]);
    expect(checkShape(stage(true))).toEqual([]);
  });

  it("requires the closing disclaimer scene", () => {
    const board = sb();
    board.scenes.pop();
    expect(checkShape(board).some((f) => f.message.includes("disclaimer"))).toBe(true);
  });
});

const report = (over: Partial<RenderReport> = {}): RenderReport => ({
  storyboard: "storyboard.json",
  seconds: 14.4,
  fps: 30,
  fixtureArt: false,
  scenes: [
    { scene: 0, type: "hero", overflow: [], outOfSafeZone: [], art: [{ id: "aug:Test", via: "local", ok: true }] },
    { scene: 1, type: "explain", overflow: [], outOfSafeZone: [], art: [{ id: "aug:Test", via: "local", ok: true }] },
  ],
  ...over,
});

describe("checkRenderReport", () => {
  it("warns when a looping clip's last frame is far from its first, and says nothing when it was not measured", () => {
    expect(checkRenderReport(report({ loopDiff: 2 }))).toEqual([]);
    expect(checkRenderReport(report({ loopDiff: null }))).toEqual([]);
    expect(checkRenderReport(report())).toEqual([]);
    const findings = checkRenderReport(report({ loopDiff: 14 }));
    expect(findings).toEqual([expect.objectContaining({ severity: "warn", check: "loop" })]);
  });

  it("passes a clean render", () => {
    expect(checkRenderReport(report())).toEqual([]);
  });

  it("fails on text overflow and on anything outside the safe zone", () => {
    const bad = report();
    bad.scenes[1].overflow = ["Twin Fire"];
    bad.scenes[0].outOfSafeZone = ["body (0,0 to 600,900)"];
    const findings = checkRenderReport(bad);
    expect(findings.map((f) => f.check).sort()).toEqual(["overflow", "safe-zone"]);
    expect(findings.every((f) => f.severity === "error")).toBe(true);
  });

  it("fails when art did not load, whichever way it was meant to", () => {
    const bad = report();
    bad.scenes[0].art = [{ id: "aug:Test", via: "missing", ok: false }];
    expect(checkRenderReport(bad)[0]).toMatchObject({ severity: "error", check: "art" });
  });

  it("marks fixture art as not postable", () => {
    const findings = checkRenderReport(report({ fixtureArt: true }));
    expect(findings).toEqual([expect.objectContaining({ severity: "error", check: "fixture-art" })]);
    // A layout preview may accept it.
    expect(checkRenderReport(report({ fixtureArt: true }), { allowFixtureArt: true })).toEqual([]);
  });
});

describe("summarize", () => {
  it("is ok only without errors", () => {
    expect(summarize([])).toEqual({ ok: true, errors: 0, warnings: 0 });
    expect(summarize([{ severity: "warn", check: "x", message: "m" }])).toEqual({ ok: true, errors: 0, warnings: 1 });
    expect(summarize([{ severity: "error", check: "x", message: "m" }])).toEqual({ ok: false, errors: 1, warnings: 0 });
  });
});
