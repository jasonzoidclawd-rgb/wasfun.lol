import { describe, expect, it } from "vitest";
import { listCandidates, MIN_PATCH_ROWS, pbeNewStatus, planCandidate, type DataContext } from "../../../scripts/shorts/formats";
import type { AugmentRowLike } from "../../../scripts/shorts/facts";
import { lintCopy } from "../../../scripts/shorts/qa";

const augment = (slug: string, text: string | null, extra: Partial<AugmentRowLike> = {}): AugmentRowLike => ({
  slug,
  name: slug.replace(/-/g, " "),
  rarity: "gold",
  augmentId: slug.toUpperCase(),
  availability: { status: "confirmed_live" },
  ...(text ? { wikiDescription: text } : {}),
  ...extra,
});

const LONG = "Every few seconds you gain 15% attack speed and heal for 30 health when you hit an enemy champion with a basic attack.";

const ctx: DataContext = {
  augments: [augment("twin-fire", LONG), augment("stub", "Gain 1."), augment("holes", "Deal @Damage@ damage to the nearest enemy in range, every few seconds, forever.")],
  pbeEvents: [
    {
      entity_type: "augment",
      canonical_id: "ARAM_Reworded",
      slug: "reworded",
      names: { en: "Reworded" },
      change_kind: "text",
      fields_changed: ["tooltip"],
      before: { tooltip: "Heal for 30 health when you hit an enemy champion with a basic attack." },
      after: { tooltip: "Heal for 50 health when you hit an enemy champion with a basic attack." },
    },
    {
      entity_type: "augment",
      canonical_id: "ARAM_Spacing",
      slug: "spacing",
      names: { en: "Spacing" },
      change_kind: "text",
      fields_changed: ["tooltip"],
      before: { tooltip: "Heal for 30  health." },
      after: { tooltip: "Heal for 30 health." },
    },
    ...Array.from({ length: 3 }, (_, i) => ({
      entity_type: "augment",
      canonical_id: `New${i}`,
      slug: `new-${i}`,
      names: { en: `New ${i}` },
      change_kind: "added",
      fields_changed: [],
      before: {},
      after: { name: `New ${i}`, rarity: "gold", tooltip: "" },
    })),
  ] as DataContext["pbeEvents"],
  patches: [
    {
      version: "26.99",
      sections: [
        {
          id: "champions",
          changes: [
            { kind: "changed", subject: { en: "Ahri" }, targets: [{ type: "champion", slug: "ahri", name: "Ahri" }], metrics: [{ label: "base_stats.health", before: "630", after: "610" }] },
          ],
        },
      ],
    },
  ] as unknown as DataContext["patches"],
  catalogs: { champions: [{ slug: "ahri", name: "Ahri" }], augments: [], items: [] },
  messages: () => ({
    explainer: { rarity: { gold: "Gold", silver: "Silver", prismatic: "Prismatic" }, kitTag: {}, types: { quest: "Quest", ability: "Ability" }, cooldown: "Cooldown" },
    reword: { rarity: { gold: "Gold", silver: "Silver", prismatic: "Prismatic" }, augment: "Augment", item: "Item" },
    patch: { fields: {}, sections: {}, kinds: {} },
  }),
};

describe("planCandidate", () => {
  it("plans an augment explainer with its source, package input and score", () => {
    const result = planCandidate("augment:twin-fire", "en", ctx);
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.clip.storyboard.id).toBe("augment:twin-fire");
    expect(result.clip.storyboard.facts?.[0].source).toMatchObject({ file: "public/data/augments.json", key: "twin-fire" });
    expect(result.clip.package).toMatchObject({ kind: "augment-explainer", pagePath: "/augments/twin-fire" });
    expect(result.clip.score).toBeGreaterThan(0);
    expect(lintCopy(result.clip.storyboard)).toEqual([]);
  });

  it("blocks thin or unfinished text instead of making a thin clip", () => {
    const stub = planCandidate("augment:stub", "en", ctx);
    expect(stub.ok).toBe(false);
    const holes = planCandidate("augment:holes", "en", ctx);
    expect(holes).toMatchObject({ ok: false });
  });

  it("plans a wording change with both texts as facts keyed by the PBE id", () => {
    const result = planCandidate("reword:augment:reworded", "en", ctx);
    if (!result.ok) throw new Error(result.reasons.join());
    expect(result.clip.package.kind).toBe("reword");
    expect(result.clip.storyboard.facts).toHaveLength(2);
    expect(result.clip.storyboard.facts?.every((f) => f.source.key === "ARAM_Reworded")).toBe(true);
  });

  it("blocks a text event nobody could see", () => {
    const result = planCandidate("reword:augment:spacing", "en", ctx);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.reasons.join()).toMatch(/no visible wording change/);
  });

  it("blocks a patch with fewer clean rows than a viewer needs", () => {
    const result = planCandidate("patch:26.99", "en", ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons[0]).toContain(`needs ${MIN_PATCH_ROWS}`);
  });

  it("names unknown candidates and missing rows", () => {
    expect(planCandidate("nonsense", "en", ctx)).toMatchObject({ ok: false });
    expect(planCandidate("augment:nope", "en", ctx)).toMatchObject({ ok: false });
    expect(planCandidate("patch:1.0", "en", ctx)).toMatchObject({ ok: false });
  });

  it("keeps new PBE augments blocked while the files hold names only", () => {
    const result = planCandidate("pbe-new", "en", ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reasons[0]).toMatch(/3 augments added.*none with readable text/);
  });
});

describe("pbeNewStatus", () => {
  it("counts only additions that carry readable text", () => {
    expect(pbeNewStatus(ctx)).toMatchObject({ added: 3, withText: 0 });
    const withText: DataContext = {
      ...ctx,
      pbeEvents: [
        ...ctx.pbeEvents,
        { ...ctx.pbeEvents[2], canonical_id: "Readable", slug: "readable", after: { name: "Readable", rarity: "gold", tooltip: "Gain 10% attack speed." } },
        { ...ctx.pbeEvents[2], canonical_id: "Holes", slug: "holes-2", after: { name: "Holes", rarity: "gold", tooltip: "Gain @Amount@ speed." } },
      ],
    };
    expect(pbeNewStatus(withText)).toMatchObject({ added: 5, withText: 1 });
  });
});

describe("listCandidates", () => {
  it("lists every format with ready ones first and a reason for each blocked one", () => {
    const list = listCandidates("en", ctx);
    expect(list.map((c) => c.format)).toEqual(expect.arrayContaining(["augment-explainer", "reword", "patch-day", "pbe-new"]));
    const twin = list.find((c) => c.id === "augment:twin-fire");
    expect(twin?.ready).toBe(true);
    for (const c of list.filter((x) => !x.ready)) expect(c.reasons.length).toBeGreaterThan(0);
    const firstBlocked = list.filter((c) => c.format === "augment-explainer").findIndex((c) => !c.ready);
    const lastReady = list.filter((c) => c.format === "augment-explainer").map((c) => c.ready).lastIndexOf(true);
    expect(lastReady).toBeLessThan(firstBlocked);
  });
});
