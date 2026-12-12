import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { loadScorePack, resetScorePack } from "../score/pack";
import { loadOwnChampionAugments } from "../champions/augment-pool";
import { AUGMENT_STATS_ENV } from "../stats/kill-switch";

afterEach(() => {
  vi.unstubAllEnvs();
  resetScorePack();
});

describe("score pack over the current feeds", () => {
  test("builds for every champion with a letter on every card of its pool", () => {
    const t0 = Date.now();
    const pack = loadScorePack();
    expect(pack).not.toBeNull();
    // a lower bound on the provider's volume, never a guessed count
    expect(pack!.meta.volume).toBeGreaterThan(1e4);
    expect(pack!.meta.carryOver).toBe(false);
    let cards = 0;
    for (const champ of pack!.champions) {
      const p = pack!.pack(champ.id);
      expect(p, champ.id).not.toBeNull();
      for (const set of Object.values(p!.sets)) {
        for (const card of set) {
          cards++;
          expect(["S", "A", "B", "C", "D"]).toContain(card.letter);
        }
      }
    }
    expect(cards).toBeGreaterThan(173 * 60);
    // one build computes every champion: keep it cheap enough for static generation
    expect(Date.now() - t0).toBeLessThan(60_000);
  }, 120_000);

  test("every augment the provider lists for a champion is on that champion's grid", () => {
    const pack = loadScorePack()!;
    const feed = JSON.parse(readFileSync(path.join(process.cwd(), "data/internal/champion-build-feed.json"), "utf-8"));
    const graded = new Set(Object.values(pack.tierLists).flatMap((set) => set.map((o) => o.id)));
    let checked = 0;
    for (const champ of pack.champions) {
      const p = pack.pack(champ.id)!;
      const onGrid = new Set(Object.values(p.sets).flatMap((set) => set.map((o) => o.id)));
      for (const a of feed.champions[champ.id].augments) {
        if (!a.augmentId || !graded.has(a.augmentId)) continue; // unresolved or not live: no letter anywhere
        checked++;
        expect(onGrid.has(a.augmentId), `${champ.id}: ${a.augmentId}`).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(2500);
  }, 120_000);

  test("pool: a card is on a champion's grid only when games show it for that champion", () => {
    const pack = loadScorePack()!;
    const read = (f: string) => JSON.parse(readFileSync(path.join(process.cwd(), "data/internal", f), "utf-8"));
    const catalog = read("augments.json").augments as { slug: string; augmentId?: string }[];
    const slugOf = new Map(catalog.filter((a) => a.augmentId).map((a) => [a.augmentId as string, a.slug]));
    const feed = read("champion-build-feed.json");
    const own = loadOwnChampionAugments();
    const measuredAnywhere = new Set(
      Object.values(feed.champions as Record<string, { augments: { augmentId?: string }[] }>).flatMap((c) => c.augments.map((a) => a.augmentId)),
    );
    let cards = 0;
    for (const champ of pack.champions) {
      const listed = new Set((feed.champions[champ.id].augments as { augmentId?: string }[]).map((a) => a.augmentId));
      const seen = own && own.patch === feed.patch ? (own.champions[champ.id] ?? {}) : {};
      for (const set of Object.values(pack.pack(champ.id)!.sets)) {
        for (const card of set) {
          cards++;
          const ok = listed.has(card.id) || (seen[slugOf.get(card.id) ?? ""] ?? 0) > 0 || !measuredAnywhere.has(card.id);
          expect(ok, `${champ.id}: ${card.id} on the grid without a game showing it`).toBe(true);
        }
      }
    }
    expect(cards).toBeGreaterThan(173 * 60);
  }, 120_000);

  test("a card's letter is the tier list's letter: graded across all champions, not within the pool", () => {
    const pack = loadScorePack()!;
    const tier = new Map(Object.values(pack.tierLists).flatMap((set) => set.map((o) => [o.id, o.letter] as const)));
    for (const slug of ["yasuo", "aatrox", "lux"]) {
      for (const set of Object.values(pack.pack(slug)!.sets)) for (const c of set) expect(c.letter, `${slug} ${c.id}`).toBe(tier.get(c.id));
    }
  }, 120_000);

  test("is null while the kill switch is off", () => {
    vi.stubEnv(AUGMENT_STATS_ENV, "off");
    resetScorePack();
    expect(loadScorePack()).toBeNull();
  });
});
