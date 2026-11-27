import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  MIN_AUGMENT_DEVICES,
  MIN_AUGMENT_SEEN,
  MIN_CHAMPION_GAMES,
  MIN_DAMAGE_HOLDERS,
  championBands,
  damageShares,
  offerRates,
  patchesWithData,
  pickPatch,
  recordBoards,
  wilson,
  type ChampionBandRow,
  type OfferRow,
} from "@/lib/member-stats/build";
import { clearMemberStatsCache, readMemberStats, readView } from "@/lib/member-stats/read";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const champs = [
  { slug: "jinx", name: "Jinx" },
  { slug: "shen", name: "Shen" },
];
const augs = [
  { slug: "bees", name: "Bees" },
  { slug: "recursion", name: "Recursion" },
];

const band = (over: Partial<ChampionBandRow>): ChampionBandRow => ({
  patch: "26.23",
  champion_slug: "jinx",
  games: 300,
  dpm: [1000, 1900, 3400],
  taken_games: 300,
  taken_pm: [1100, 1600, 2200],
  gold_games: 300,
  gold_pm: [860, 980, 1100],
  ...over,
});

describe("champion bands", () => {
  test("a champion under the game threshold is hidden and counted, never shown", () => {
    const rows = [band({}), band({ champion_slug: "shen", games: MIN_CHAMPION_GAMES - 1 })];
    const out = championBands(rows, "26.23", champs);
    expect(out.rows.map((r) => r.slug)).toEqual(["jinx"]);
    expect(out.hidden).toBe(1);
    expect(out.games).toBe(300 + MIN_CHAMPION_GAMES - 1);
  });

  test("a measure with too few filled games is a gap, not zero", () => {
    const out = championBands([band({ taken_games: 12, taken_pm: [1, 2, 3] })], "26.23", champs);
    expect(out.rows[0].taken).toBeNull();
    expect(out.rows[0].dpm?.values).toEqual([1000, 1900, 3400]);
  });

  test("a champion missing from the catalog is hidden, not shown as a slug", () => {
    const out = championBands([band({ champion_slug: "not-a-champion" })], "26.23", champs);
    expect(out.rows).toEqual([]);
    expect(out.hidden).toBe(1);
  });

  test("patches are those with a showable band, newest first; an unknown request falls back", () => {
    const rows = [band({ patch: "26.5" }), band({ patch: "26.23" }), band({ patch: "26.22", games: 3 })];
    expect(patchesWithData(rows)).toEqual(["26.23", "26.5"]);
    expect(pickPatch(["26.23", "26.5"], "26.5")).toBe("26.5");
    expect(pickPatch(["26.23", "26.5"], "26.22")).toBe("26.23");
    expect(pickPatch([], undefined)).toBeNull();
  });
});

describe("pick-screen take rates", () => {
  const offer = (over: Partial<OfferRow>): OfferRow => ({
    patch: "26.23", augment_slug: "bees", round: null, seen: 40, taken: 10, devices: 8, ...over,
  });

  test("thresholds on sightings and on overlays both apply", () => {
    const rows = [
      offer({}),
      offer({ augment_slug: "recursion", seen: MIN_AUGMENT_SEEN - 1 }),
      offer({ augment_slug: "recursion", patch: "26.22", devices: MIN_AUGMENT_DEVICES - 1 }),
    ];
    expect(offerRates(rows, "26.23", augs).rows.map((r) => r.slug)).toEqual(["bees"]);
    expect(offerRates(rows, "26.23", augs).hidden).toBe(1);
    expect(offerRates(rows, "26.22", augs).rows).toEqual([]);
  });

  test("round rows and augment rows stay apart", () => {
    const rows = [offer({}), offer({ augment_slug: null, round: 2, seen: 500, taken: 100 })];
    const out = offerRates(rows, "26.23", augs);
    expect(out.rows).toHaveLength(1);
    expect(out.rounds).toEqual([expect.objectContaining({ round: 2, rate: 0.2, seen: 500 })]);
  });

  test("Wilson interval matches the closed form for zero successes", () => {
    // 0 of n: upper bound = z^2 / (n + z^2); 0 of 10 → 0.2775
    const [low, high] = wilson(0, 10);
    expect(low).toBe(0);
    expect(high).toBeCloseTo(3.8415 / 13.8415, 3);
  });
});

describe("augment damage share", () => {
  test("an augment needs enough holders; an empty view is an empty list, not a filled one", () => {
    expect(damageShares([], "26.23", augs)).toEqual({ rows: [], hidden: 0, holders: 0 });
    const rows = [
      { patch: "26.23", augment_slug: "bees", holders: MIN_DAMAGE_HOLDERS, share: [0.1, 0.2, 0.3] },
      { patch: "26.23", augment_slug: "recursion", holders: MIN_DAMAGE_HOLDERS - 1, share: [0.5, 0.6, 0.7] },
    ];
    const out = damageShares(rows, "26.23", augs);
    expect(out.rows.map((r) => r.slug)).toEqual(["bees"]);
    expect(out.hidden).toBe(1);
  });
});

describe("records", () => {
  test("game records carry no champion; an unknown champion's record is dropped", () => {
    const rows = [
      { patch: "26.23", measure: "kills", place: 1, champion_slug: "ghost", value: 90, duration_seconds: 3000, out_of: 9 },
      { patch: "26.23", measure: "kills", place: 2, champion_slug: "jinx", value: 80, duration_seconds: 2000, out_of: 9 },
      { patch: "26.23", measure: "game_kills", place: 1, champion_slug: null, value: 323, duration_seconds: 3281, out_of: 3 },
    ];
    const boards = recordBoards(rows, "26.23", champs);
    expect(boards.map((b) => b.measure)).toEqual(["kills", "game_kills"]);
    expect(boards[0].entries.map((e) => e.champion?.slug)).toEqual(["jinx"]);
    expect(boards[1].entries[0].champion).toBeNull();
  });
});

describe("reader", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    clearMemberStatsCache();
  });

  test("without Supabase settings every view is a gap (null)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await readView("member_champion_bands_daily")).toBeNull();
  });

  test("pages through a view and keeps it for the hour", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    const pages = [Array.from({ length: 1000 }, (_, i) => ({ i })), [{ i: 1000 }]];
    const fetch = vi.fn(async () => Response.json(pages.shift()));
    const rows = await readView<{ i: number }>("member_champion_bands", { fetch, now: 0 });
    expect(rows).toHaveLength(1001);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(await readView("member_champion_bands", { fetch, now: 59 * 60 * 1000 })).toHaveLength(1001);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test("a failed read is a gap, not an empty list", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    const fetch = vi.fn(async () => new Response("no", { status: 500 }));
    expect(await readView("member_match_records", { fetch })).toBeNull();
  });

  test("with the augment-statistics switch off, augment views are never requested", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service");
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      seen.push(new URL(url).pathname);
      return Response.json([]);
    }));
    const rows = await readMemberStats(false);
    vi.unstubAllGlobals();
    expect(rows.offers).toBeNull();
    expect(rows.damage).toBeNull();
    expect(seen.sort()).toEqual(["/rest/v1/member_champion_bands_daily", "/rest/v1/member_match_records_daily"]);
  });
});

describe("contracts", () => {
  const page = read("src/app/[locale]/member-stats/page.tsx");
  const sql = read("supabase/migrations/20261127_member_match_stats.sql");

  test("the page is off with member extras, and gates before reading any statistic", () => {
    const flag = page.indexOf("if (!memberExtrasEnabled()) notFound();");
    const gate = page.indexOf("await requireActiveEntitlement()");
    const data = page.indexOf("readMemberStats(augmentStats)");
    expect(flag).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(flag);
    expect(data).toBeGreaterThan(gate);
    expect(page).toMatch(/robots: \{ index: false, follow: false \}/);
  });

  test("every view is service-role only and none reads a result column", () => {
    const views = [...sql.matchAll(/create or replace view public\.(\w+)/g)].map((m) => m[1]);
    expect(views.sort()).toEqual(["member_augment_damage_share", "member_augment_offer_counts", "member_champion_bands", "member_match_records"]);
    for (const view of views) expect(sql).toContain(`revoke all on public.${view} from anon, authenticated;`);
    const code = sql.replace(/--.*$/gm, "");
    expect(code).not.toMatch(/\bwon\b|contributor_won|win/i);
  });

  test("damage taken and mitigated never become records", () => {
    const records = sql.slice(sql.indexOf("create or replace view public.member_match_records"));
    expect(records.replace(/--.*$/gm, "")).not.toMatch(/damage_taken|self_mitigated/);
  });
});

describe("daily snapshot", () => {
  const sql = read("supabase/migrations/20261127_member_match_stats_snapshot.sql");
  const code = sql.replace(/--.*$/gm, "");

  test("the four views get service-role-only daily snapshots, and the reader reads those", () => {
    const views = [...code.matchAll(/create materialized view public\.(\w+)/g)].map((m) => m[1]);
    expect(views.sort()).toEqual(["member_augment_damage_share_daily", "member_augment_offer_counts_daily", "member_champion_bands_daily", "member_match_records_daily"]);
    const reader = read("src/lib/member-stats/read.ts");
    for (const view of views) {
      expect(reader).toContain(`"${view}"`);
      expect(code).toContain(`revoke all on public.${view} from anon, authenticated;`);
      expect(code).toContain(`refresh materialized view public.${view};`);
    }
    expect(code).not.toMatch(/\bwon\b|contributor_won|win/i);
  });

  test("the refresh runs from pg_cron once a day and no API role can call it", () => {
    expect(code).toContain("revoke all on function public.refresh_member_stats() from public, anon, authenticated, service_role;");
    expect(code).toMatch(/cron\.schedule\('member-stats-refresh', '23 3 \* \* \*', 'select public\.refresh_member_stats\(\)'\)/);
  });
});
