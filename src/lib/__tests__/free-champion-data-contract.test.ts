import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { buildChampionPlan } from "@/lib/champion-plans/build";
import { buildPickPayload } from "@/lib/score/pick-payload";
import { loadScorePack } from "@/lib/score/pack";
import { loadIconIndex, loadItemNames } from "@/lib/score/assets";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { computeChampionAugmentTable, type ChampionStatsFeed } from "@/lib/champions/champion-stats-detail";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { buildItemIds, computeChampionBuilds, resolveBuildItems, type FeedBuilds } from "@/lib/champions/champion-builds";
import { routing } from "@/i18n/routing";

/**
 * The free Champion data contract, proved against the real current dataset.
 *
 * The rule it exists to protect: a free visitor — signed out or signed in
 * without a membership — sees every augment the champion can actually be
 * offered, with a truthful win rate where it is measured: the champion's own
 * when the provider publishes champion-specific rows (owner decision
 * 2026-10-13 #25), else the global one. Membership never unlocks the basic pool.
 */
const ROOT = process.cwd();
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const LOCALES = routing.locales;
const RARITIES = ["prismatic", "gold", "silver"] as const;

// Champions with NO curated public S-tier combo teaser. Pool completeness must
// not depend on editorial data, so these are the load-bearing regression cases.
const NO_COMBO_CHAMPIONS = ["caitlyn", "jinx"];
// Ordinary populated champions, smoke cases only. Nothing may special-case them.
const POPULATED_CHAMPIONS = ["yasuo", "twistedfate", "ahri"];

const champions = JSON.parse(read("public/data/champions.json")).champions as {
  slug: string;
  kit_tags?: string[];
}[];
const { augments } = JSON.parse(read("public/data/augments.json")) as {
  augments: { augmentId?: string; slug: string; icon: string; rarity: string; kit_tags?: string[] }[];
};

const buildFeed = JSON.parse(read("data/internal/champion-build-feed.json")) as {
  provenance?: { provider?: string };
  semantics: Record<string, { status: string; rowsEqualToGlobal?: number; rowsCompared?: number }>;
  champions: Record<string, { augments?: { augmentId?: string; winRate?: number; appearanceRate?: number; games?: number; stages?: Record<string, unknown> }[]; builds?: FeedBuilds }>;
};
const championSpecific = buildFeed.semantics["augments[].winRate"].status === "champion-specific";
// Per-pick rows exist only when the provider splits a pair by pick (ARAMKit does; the AramHex gap lane does not).
const feedHasStages = Object.values(buildFeed.champions).some((c) =>
  (c.augments ?? []).some((r) => r.stages && Object.keys(r.stages).length > 0),
);

function planFor(slug: string, locale = "en") {
  const pack = loadScorePack();
  if (!pack) return null;
  const champ = champions.find((c) => c.slug === slug);
  if (!champ) return null;
  const payload = buildPickPayload({
    pack,
    slug,
    locale,
    championRecord: champ as never,
    icons: loadIconIndex(),
    items: loadItemNames(),
  });
  if (!payload) return null;
  return buildChampionPlan({
    payload,
    championKit: champ.kit_tags ?? [],
    catalog: augments,
    stats: loadAugmentStats(),
    // as the plan page's loadChampionStatsDetail, with the feed parsed once
    champion: computeChampionAugmentTable(buildFeed as ChampionStatsFeed, slug),
    minGames: PICK_MIN_GAMES,
    locale,
  });
}


describe("free champion data contract", () => {
  test("the statistics kill switch is on, so this suite is asserting real numbers", () => {
    expect(augmentStatsEnabled()).toBe(true);
  });

  // §1 + §12 — every current champion resolves a complete, non-empty pool.
  test("every champion resolves a non-empty pool with no duplicate augments", () => {
    const failures: string[] = [];
    for (const champ of champions) {
      const plan = planFor(champ.slug);
      if (!plan) {
        failures.push(`${champ.slug}: no plan`);
        continue;
      }
      const rows = plan.columns.flatMap((c) => c.rows);
      if (rows.length === 0) failures.push(`${champ.slug}: empty pool`);
      const ids = rows.map((r) => r.augmentId);
      if (new Set(ids).size !== ids.length) failures.push(`${champ.slug}: duplicate augment rows`);
    }
    expect(failures).toEqual([]);
  });

  // §1 — the pool is not truncated to the provider's observed rows, nor to any top-N.
  // The provider publishes exactly 6 per rarity; the engine's offered pool is far larger.
  test("the pool is the engine's offered set, not the provider's six-per-rarity rows", () => {
    for (const slug of [...NO_COMBO_CHAMPIONS, ...POPULATED_CHAMPIONS]) {
      const plan = planFor(slug);
      expect(plan, slug).toBeTruthy();
      for (const col of plan!.columns) {
        expect(col.rows.length, `${slug}/${col.rarity}`).toBeGreaterThan(20);
      }
    }
  });

  // §1 + §12 — absence of curated combos must not shrink the pool.
  test("champions with no public combo teaser still get the full pool", () => {
    const combos = JSON.parse(read("public/data/combos.json")).combos as { champion: string }[];
    for (const slug of NO_COMBO_CHAMPIONS) {
      expect(combos.filter((c) => c.champion === slug), `${slug} should have no teaser`).toHaveLength(0);
      const rows = planFor(slug)!.columns.flatMap((c) => c.rows);
      expect(rows.length, slug).toBeGreaterThan(100);
    }
    // and its size is set by the game's pool, never by combos: with
    // champion-specific rows, every augment the provider measured on the
    // champion is listed, teaser or not (pools differ by champion: Riot offers
    // some augments only to some champions, owner decision 2026-10-29)
    if (championSpecific) {
      const catalogIds = new Set(augments.map((a) => a.augmentId));
      for (const slug of [...NO_COMBO_CHAMPIONS, ...POPULATED_CHAMPIONS]) {
        const listed = new Set(planFor(slug)!.columns.flatMap((c) => c.rows).filter((r) => r.wr != null).map((r) => r.augmentId));
        const measured = (buildFeed.champions[slug]?.augments ?? []).filter((r) => r.augmentId && catalogIds.has(r.augmentId));
        expect(measured.filter((r) => !listed.has(r.augmentId!)).map((r) => r.augmentId), slug).toEqual([]);
      }
    } else {
      const bare = planFor("caitlyn")!.columns.flatMap((c) => c.rows).length;
      const populated = planFor("ahri")!.columns.flatMap((c) => c.rows).length;
      expect(Math.abs(bare - populated)).toBeLessThan(20);
    }
  });

  // §2 — WR/PR come from exactly one source: the champion's own feed row when
  // the feed is champion-specific, else the global feed by augment id. Neither
  // falls back to the other, and never to the pack's per-champion copy.
  test("every measured WR/PR is the champion's own row, or the global value when the feed has none", () => {
    const sem = buildFeed.semantics["augments[].winRate"];
    expect(["global-copy", "champion-specific"]).toContain(sem.status);
    if (sem.status === "global-copy") expect(sem.rowsEqualToGlobal).toBe(sem.rowsCompared);
    const stats = loadAugmentStats()!;
    for (const slug of [...NO_COMBO_CHAMPIONS, ...POPULATED_CHAMPIONS]) {
      const plan = planFor(slug)!;
      expect(plan.scope, slug).toBe(championSpecific ? "champion" : "global");
      const own = new Map((buildFeed.champions[slug]?.augments ?? []).map((r) => [r.augmentId, r]));
      for (const row of plan.columns.flatMap((c) => c.rows)) {
        if (championSpecific) {
          const mine = own.get(row.augmentId);
          expect(row.wr, `${slug}/${row.slug}`).toBe(mine?.winRate ?? null);
          expect(row.pr, `${slug}/${row.slug}`).toBe(mine?.appearanceRate ?? null);
          expect(row.games, `${slug}/${row.slug}`).toBe(mine?.games ?? null);
        } else {
          const global = stats.byId.get(row.augmentId);
          expect(row.wr, `${slug}/${row.slug}`).toBe(global?.wr ?? null);
        }
      }
    }
    // build.ts must not reintroduce the fallback to the pack's per-champion value
    expect(read("src/lib/champion-plans/build.ts")).not.toContain("?? card.winRate");
  });

  // §2 — the bug report of 2026-10-15: every champion's plan showed the same
  // numbers. With champion-specific rows, every one of the champions gets a
  // plan whose numbers (overall and at each pick) are its own and no other's.
  test("every champion's plan numbers are its own, overall and at every pick", () => {
    if (!championSpecific) return;
    const seen = new Map<string, string>();
    const failures: string[] = [];
    for (const champ of champions) {
      const plan = planFor(champ.slug);
      if (!plan) {
        failures.push(`${champ.slug}: no plan`);
        continue;
      }
      const rows = plan.columns.flatMap((c) => c.rows);
      const measured = rows.filter((r) => r.wr !== null);
      if (measured.length === 0) failures.push(`${champ.slug}: no measured row`);
      const perPick = rows.some((r) => Object.keys(r.stages).length > 0);
      if (feedHasStages && !perPick) failures.push(`${champ.slug}: no per-pick numbers`);
      if (!feedHasStages && perPick) failures.push(`${champ.slug}: per-pick numbers the feed does not carry`);
      const key = JSON.stringify(rows.map((r) => [r.augmentId, r.wr, r.pr, r.games, r.stages]));
      const twin = seen.get(key);
      if (twin) failures.push(`${champ.slug}: same plan numbers as ${twin}`);
      seen.set(key, champ.slug);
    }
    expect(failures).toEqual([]);
    expect(seen.size).toBe(champions.length);
  });

  // §2 — a missing measurement removes the number, never the row.
  test("an unmeasured augment keeps its row and renders WR as unavailable", () => {
    const plan = buildChampionPlan({
      payload: {
        champion: { slug: "x", name: "X", icon: null, letter: null, outlined: false, winRate: 50 },
        meta: { patch: "26.19", dataDate: "2026-09-25", provider: "fixture", tau: 1 },
        rarities: {
          prismatic: [
            { id: "A1", name: "Alpha", icon: "", letter: "A", outlined: false, order: 0, plan: true, m: 1, v: 1, winRate: 99, pick: null, gamble: false },
            { id: "A2", name: "Beta", icon: "", letter: "A", outlined: false, order: 1, plan: true, m: 1, v: 1, winRate: 98, pick: null, gamble: false },
          ],
          gold: [],
          silver: [],
        },
        boots: [],
        builds: [],
      } as never,
      championKit: [],
      catalog: [
        { augmentId: "A1", slug: "alpha", icon: "", rarity: "prismatic" },
        { augmentId: "A2", slug: "beta", icon: "", rarity: "prismatic" },
      ],
      // only A1 is measured
      stats: { patch: "26.19", dataDate: "2026-09-25", byId: new Map([["A1", { wr: 55, pr: 10, wrDay: null, prDay: null }]]) } as never,
      locale: "en",
    });
    const rows = plan.columns[0].rows;
    expect(rows).toHaveLength(2); // the unmeasured augment did NOT disappear
    expect(rows[0]).toMatchObject({ augmentId: "A1", wr: 55 });
    // unmeasured sorts last and carries no substituted number
    expect(rows[1]).toMatchObject({ augmentId: "A2", wr: null });
    expect(rows[1].wr).not.toBe(98); // not the provider/pack copy
  });

  // §3 — the appearance value is never relabelled as a pick rate. How many rows
  // carry it depends on the provider (sparse from arammayhem, most rows from
  // ARAMGG), so the guard is that it is not the global pick rate under another name.
  test("`seen` stays a separate quantity and is never aliased to pr", () => {
    for (const slug of POPULATED_CHAMPIONS) {
      if (championSpecific) {
        // PR is already the champion's own appearance rate; a Seen chip would repeat it
        expect(planFor(slug)!.columns.flatMap((c) => c.rows).every((r) => r.seen === null), slug).toBe(true);
        continue;
      }
      const rows = planFor(slug)!.columns.flatMap((c) => c.rows);
      const seen = rows.filter((r) => r.seen != null);
      expect(seen.length, slug).toBeGreaterThan(0);
      const aliased = seen.filter((r) => r.pr != null && r.seen === r.pr);
      expect(aliased.length, slug).toBeLessThan(seen.length / 2);
    }
    const view = read("src/components/champion-plans/PlanView.tsx");
    // the Seen chip carries its own label and scope note, not the PR label
    expect(view).toContain('tb("seen")');
    expect(view).toContain('tb("seenScope")');
  });

  // §4 — free ordering uses only publicly visible facts.
  test("free ordering is rarity, then thin rows last, then WR desc, then localized name", () => {
    for (const slug of [...NO_COMBO_CHAMPIONS, ...POPULATED_CHAMPIONS]) {
      const plan = planFor(slug)!;
      expect(plan.columns.map((c) => c.rarity)).toEqual([...RARITIES]);
      for (const col of plan.columns) {
        const collator = new Intl.Collator("en");
        for (let i = 1; i < col.rows.length; i++) {
          const prev = col.rows[i - 1];
          const cur = col.rows[i];
          const thin = (r: typeof cur) => r.games !== null && r.games < PICK_MIN_GAMES;
          if (prev.wr === null) {
            // once unmeasured begins, no measured row may follow
            expect(cur.wr, `${slug}/${col.rarity}: measured after unmeasured`).toBeNull();
          } else if (cur.wr !== null && thin(prev) !== thin(cur)) {
            expect(thin(prev), `${slug}/${col.rarity}: thin row before a ranked one @${i}`).toBe(false);
          } else if (cur.wr !== null) {
            expect(prev.wr, `${slug}/${col.rarity} @${i}`).toBeGreaterThanOrEqual(cur.wr);
            if (prev.wr === cur.wr) {
              expect(collator.compare(prev.name, cur.name), `${slug}/${col.rarity} tie @${i}`).toBeLessThanOrEqual(0);
            }
          }
        }
      }
    }
  });

  // §4 — the private graded order must not determine the public ordering.
  test("the engine's graded order does not decide row position", () => {
    const build = read("src/lib/champion-plans/build.ts");
    expect(build).not.toContain("a.order - b.order");
    // and empirically: the public order differs from the graded order
    const plan = planFor("ahri")!;
    const col = plan.columns.find((c) => c.rarity === "gold")!;
    // thin rows sort after ranked ones whatever their WR, so compare the ranked rows
    const byWr = [...col.rows].filter((r) => r.wr !== null && !(r.games !== null && r.games < PICK_MIN_GAMES));
    expect(byWr.length).toBeGreaterThan(5);
    expect(byWr[0].wr!).toBeGreaterThanOrEqual(byWr[byWr.length - 1].wr!);
  });

  // §5 — no protected internals reach the public row shape.
  test("a plan row exposes no member-only field", () => {
    const row = planFor("yasuo")!.columns[0].rows[0];
    for (const forbidden of ["score", "oracleScore", "scoreBreakdown", "letter", "grade", "m", "v"]) {
      expect(Object.keys(row), forbidden).not.toContain(forbidden);
    }
  });

  // §6/§7 — the free surface does not depend on auth. The plan route has no
  // entitlement gate at all, so signed-out and signed-in non-members are identical.
  test("the plan route is not gated on authentication or membership", () => {
    const page = read("src/app/[locale]/champions/[slug]/plan/page.tsx");
    expect(page).not.toContain("requireActiveEntitlement");
    expect(page).not.toContain("MembershipGate");
  });

  // §9B — kill switch off means no numbers at all, and no stale fallback.
  test("with the kill switch off no statistic is produced", () => {
    const prev = process.env.WASFUN_AUGMENT_STATS;
    process.env.WASFUN_AUGMENT_STATS = "off";
    try {
      expect(augmentStatsEnabled()).toBe(false);
      expect(loadAugmentStats()).toBeNull();
      expect(loadScorePack()).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.WASFUN_AUGMENT_STATS;
      else process.env.WASFUN_AUGMENT_STATS = prev;
    }
  });

  // §9C — an empty pool is a pipeline fault and must not read as product content.
  test("an empty pool renders a neutral failure state, not 'no augments'", () => {
    const page = read("src/app/[locale]/champions/[slug]/plan/page.tsx");
    expect(page).toContain("poolUnavailable");
    for (const locale of LOCALES) {
      const m = JSON.parse(read(`messages/${locale}.json`));
      expect(m.planMeter.poolUnavailable, `${locale}.planMeter.poolUnavailable`).toBeTruthy();
      expect(String(m.planMeter.poolUnavailable).toLowerCase()).not.toContain("no augments");
    }
  });

  // §11 — required copy exists in every supported locale.
  test("free-surface labels and empty states exist in all five locales", () => {
    for (const locale of LOCALES) {
      const m = JSON.parse(read(`messages/${locale}.json`)) as Record<string, Record<string, string>>;
      for (const key of ["wr", "pr", "seen", "seenScope", "scopeAll"]) {
        expect(m.bc[key], `${locale}.bc.${key}`).toBeTruthy();
      }
      for (const key of ["offered", "unavailable", "poolUnavailable", "footnote_aramgg", "footnote_arammayhem"]) {
        expect(m.planMeter[key], `${locale}.planMeter.${key}`).toBeTruthy();
      }
    }
  });

  // §12 — no champion is special-cased anywhere in the shared surface.
  test("no champion slug is hardcoded in the shared champion/plan surface", () => {
    const slugs = champions.map((c) => c.slug).filter((s) => s.length > 5);
    const files = [
      "src/app/[locale]/champions/[slug]/champion-detail.tsx",
      "src/app/[locale]/champions/[slug]/plan/page.tsx",
      "src/components/champions/ChampionOverview.tsx",
      "src/components/champion-plans/PlanView.tsx",
      "src/lib/champion-plans/build.ts",
    ];
    const hits: string[] = [];
    for (const f of files) {
      const src = read(f).toLowerCase();
      for (const slug of slugs) {
        if (src.includes(`"${slug}"`) || src.includes(`'${slug}'`)) hits.push(`${f}: ${slug}`);
      }
    }
    expect(hits).toEqual([]);
  });

  // Item builds: once the feed carries them, every champion has its own.
  test("every champion has its own item builds once the feed carries them, with every item in the catalog", () => {
    const items = JSON.parse(read("public/data/items.json"));
    const withBuilds = champions.filter((c) => buildFeed.champions[c.slug]?.builds);
    if (withBuilds.length === 0) {
      // only a provider without builds (a gap lane) may leave them out; ARAMKit carries them
      expect(buildFeed.provenance?.provider).not.toBe("aramkit");
      return;
    }
    const seen = new Map<string, string>();
    const failures: string[] = [];
    const familyNames = LOCALES.map((locale) => [locale, JSON.parse(read(`messages/${locale}.json`)).itemBuild?.family ?? {}] as const);
    for (const champ of champions) {
      const b = computeChampionBuilds(buildFeed.champions[champ.slug]?.builds, PICK_MIN_GAMES);
      if (!b || b.families.length === 0 || b.slots.length === 0) {
        failures.push(`${champ.slug}: no builds`);
        continue;
      }
      const print = JSON.stringify([b.families.map((f) => f.cores.map((c) => [c.items, c.games])), b.slots]);
      if (seen.has(print)) failures.push(`${champ.slug}: same builds as ${seen.get(print)}`);
      seen.set(print, champ.slug);
      for (const f of b.families) {
        for (const [locale, names] of familyNames) {
          if (!names[f.key]) failures.push(`${champ.slug}: build family ${f.key} has no ${locale} name`);
        }
      }
      const ids = buildItemIds(b);
      const known = resolveBuildItems(ids, items, "zh-TW");
      const unknown = ids.filter((id) => !known[id]);
      if (unknown.length) failures.push(`${champ.slug}: items not in the catalog ${unknown.join(",")}`);
    }
    expect(failures).toEqual([]);
  });
});
