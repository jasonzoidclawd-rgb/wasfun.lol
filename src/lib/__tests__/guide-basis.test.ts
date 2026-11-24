import { describe, expect, test } from "vitest";
import { augmentGuide, guideEntries, guideStatus } from "@/lib/augments/augment-guides";
import { basisFailures, riotValue, type PointBasis, type RiotAugmentFields, type RiotKey } from "@/lib/augments/guide-basis";
import { computeDrift, driftMarkdown } from "../../../scripts/guide_drift";

/** A Riot record and wiki text built from what the points say they rest on: everything holds. */
function holding(basis: PointBasis[]): { riot: RiotAugmentFields; wiki: string } {
  const riot: RiotAugmentFields = { values: {}, formulas: {}, tooltip: "" };
  const wiki: string[] = [];
  for (const b of basis) {
    for (const [key, value] of Object.entries(b.riot ?? {}) as [RiotKey, number][]) {
      const [table, name] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
      (table === "values" ? riot.values! : riot.formulas!)[name] = value;
    }
    riot.tooltip += (b.tooltip ?? []).join("<br>") + "<br>";
    wiki.push(...(b.wiki ?? []));
  }
  return { riot, wiki: wiki.map((w) => (/[.!?]$/.test(w) ? w : `${w}.`)).join(" ") };
}

const SLUG = "weapon-of-destiny";
const entry = guideEntries()[SLUG];

describe("key points bound to Riot's data", () => {
  test("reads values and formulas by key, ignoring float noise", () => {
    const riot = { values: { GoldValue: 200 }, formulas: { "CritChance.0.Number": 0.25 } };
    expect(riotValue(riot, "values:GoldValue")).toBe(200);
    expect(riotValue(riot, "formulas:CritChance.0.Number")).toBe(0.25);
    expect(riotValue(riot, "values:Missing")).toBeNull();
    expect(basisFailures({ riot: { "values:X": 0.09 } }, { wiki: "", riot: { values: { X: 0.0900000035 } } })).toEqual([]);
  });

  test("every point shows while what it rests on holds", () => {
    expect(entry.basis).toBeDefined();
    const ctx = holding(entry.basis!);
    expect(guideStatus(SLUG, ctx)).toEqual({ shown: [0, 1, 2], hidden: [] });
    expect(augmentGuide(SLUG, ctx, "zh-TW")).toEqual(entry.points["zh-TW"]);
  });

  test("a Riot value that moves hides only the points that use it, and says from what to what", () => {
    const ctx = holding(entry.basis!);
    ctx.riot.values!.UpgradeAP = 40;
    const status = guideStatus(SLUG, ctx)!;
    expect(status.shown).toEqual([0, 1]);
    expect(status.hidden).toEqual([{ point: 2, failures: [{ kind: "riot", key: "values:UpgradeAP", was: 50, now: 40 }] }]);
    expect(augmentGuide(SLUG, ctx, "en")).toEqual(entry.points.en.slice(0, 2));
  });

  test("a wiki sentence a point quotes that disappears hides that point; other wiki edits hide nothing", () => {
    const ctx = holding(entry.basis!);
    expect(guideStatus(SLUG, { ...ctx, wiki: `${ctx.wiki} A new sentence about Wooglet's Witchcap.` })!.hidden).toEqual([]);
    const cut = ctx.wiki.replace(entry.basis![0].wiki![0], "");
    expect(guideStatus(SLUG, { ...ctx, wiki: cut })!.hidden.map((h) => h.point)).toEqual([0]);
  });

  test("without Riot's record, no point that names a Riot value shows unchecked", () => {
    const ctx = holding(entry.basis!);
    const status = guideStatus(SLUG, { wiki: ctx.wiki, riot: null })!;
    const usesRiot = entry.basis!.flatMap((b, i) => (b.riot || b.tooltip ? [i] : []));
    expect(status.hidden.map((h) => h.point)).toEqual(usesRiot);
  });

  test("the drift report says what moved and which point it hid", () => {
    const now = holding(entry.basis!);
    const was = holding(entry.basis!);
    now.riot.values!.UpgradeAP = 40;
    now.riot.values!.UpgradeAD = 35; // no point uses it
    was.riot.values!.UpgradeAD = 30;
    const augments = [{ slug: SLUG, augmentId: "WoD", name: "Weapon of Destiny", name_zh_TW: "命定武器", wikiDescription: now.wiki }];
    const prevAugments = [{ ...augments[0], wikiDescription: `${was.wiki} An old sentence.` }];
    const drift = computeDrift({ augments, riot: new Map([["WoD", now.riot]]), prevAugments, prevRiot: new Map([["WoD", was.riot]]) });
    const wod = drift.find((d) => d.slug === SLUG)!;
    expect(wod.changes).toEqual(
      expect.arrayContaining([
        { kind: "riot", key: "values:UpgradeAP", was: 50, now: 40, uses: [2], hid: [2] },
        { kind: "riot", key: "values:UpgradeAD", was: 30, now: 35, uses: [], hid: [] },
        { kind: "wiki", removed: ["An old sentence."], added: [], uses: [], hid: [] },
      ]),
    );
    const md = driftMarkdown(drift);
    expect(md).toContain("`values:UpgradeAP`：50 → 40 → 隱藏第 3 點");
    expect(md).toContain("`values:UpgradeAD`：30 → 35 → 沒有攻略重點依賴它，無影響");
    expect(md).toContain("第 3 點已隱藏");
  });

  test("nothing moved and nothing hidden: no report", () => {
    const ctx = holding(entry.basis!);
    const augments = [{ slug: SLUG, augmentId: "WoD", wikiDescription: ctx.wiki }];
    const drift = computeDrift({ augments, riot: new Map([["WoD", ctx.riot]]), prevAugments: augments, prevRiot: new Map([["WoD", ctx.riot]]) });
    expect(drift.find((d) => d.slug === SLUG)).toBeUndefined();
  });
});
