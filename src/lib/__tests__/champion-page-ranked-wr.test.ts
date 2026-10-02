import { readFileSync } from "node:fs";
import path from "node:path";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

/**
 * Rendered: the members' "Ranked for this champion" list (proof run 36798238905, herdr B1: it printed the
 * augment's WR across all champions as a bare percentage). The page is rendered as a member over whatever
 * data/internal holds. Under champion-specific semantics each row prints the champion's own pair WR or "—" and
 * no all-champion WR at all; under any other semantics it prints the all-champion WR under a caption that says
 * so. With the kill switch off it prints no WR, and no oracle score or score breakdown either: the switch removes
 * "anything graded from" augment statistics (src/lib/stats/kill-switch.ts). Frozen replay r1 (Q18): with it off the
 * list still printed 20 scored rows with their breakdowns, and the pool section 6 scored highlights.
 */

const ROOT = process.cwd();
const read = (rel: string) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf-8"));

vi.mock("@/lib/score/pack", () => ({ loadScorePack: () => null, loadChampionLetters: () => null }));
vi.mock("@/lib/entitlements/server", () => ({ requireActiveEntitlement: async () => ({ ok: true as const }) }));
vi.mock("next-intl/server", () => ({ setRequestLocale: () => {}, getTranslations: async () => (key: string) => key }));
vi.mock("@/i18n/navigation", () => ({
  Link: "a",
  redirect: () => {},
  usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  getPathname: () => "/",
}));

type El = ReactElement<Record<string, unknown>>;
function collect(node: ReactNode, rows: El[], text: string[], scored: unknown[]): void {
  if (Array.isArray(node)) return node.forEach((n) => collect(n, rows, text, scored));
  if (typeof node === "string") return void text.push(node);
  if (!isValidElement(node)) return;
  const el = node as El;
  if (typeof el.type === "function" && el.type.name === "AugmentRow") rows.push(el);
  // every oracle score the page hands a component: a row's own, and the pool section's highlights
  if (typeof el.props.score === "number") scored.push(el.props.score);
  for (const h of (el.props.highlights as { score?: unknown }[] | undefined) ?? []) scored.push(h.score);
  collect(el.props.children as ReactNode, rows, text, scored);
}

async function rankedList(slug: string) {
  const { default: ChampionPage } = await import("@/app/[locale]/champions/[slug]/page");
  const rows: El[] = [];
  const text: string[] = [];
  const scored: unknown[] = [];
  collect(await ChampionPage({ params: Promise.resolve({ locale: "en", slug }) }), rows, text, scored);
  return {
    scored,
    caption: text.includes("acrossAll"),
    rows: rows.map((el) => {
      const cell = /data-wr-scope="(\w+)"[^>]*>([^<]*)</.exec(renderToStaticMarkup(el));
      return { augmentId: (el.props.aug as { augmentId?: string }).augmentId ?? null, scope: cell?.[1], printed: cell?.[2] };
    }),
  };
}

type PairRow = { augmentId?: string | null; winRate: number | null; wins?: number; games?: number };
const build = read("data/internal/champion-build-feed.json") as {
  semantics?: Record<string, { status?: string }>;
  champions: Record<string, { augments: PairRow[] }>;
};
const statsRows = (read("data/internal/augment-stats-feed.json") as { rows: { augmentId?: string; winRate: number | null; availability?: string }[] }).rows;
const championSpecific = build.semantics?.["augments[].winRate"]?.status === "champion-specific";
const pct = (x: number) => `${x.toFixed(1)}%`;

describe("the members' ranked list prints whose WR it is", () => {
  beforeEach(() => {
    // the page reads the entitlement only when Supabase is configured
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  });
  afterEach(() => vi.unstubAllEnvs());

  test.each(["yasuo", "jinx", "lux", "leona", "yuumi"])("%s", async (slug) => {
    const { caption, rows, scored } = await rankedList(slug);
    expect(rows.length).toBeGreaterThan(0);
    // with the switch on, members get the scored ranking (the switch-off test below is not vacuous)
    expect(scored.length).toBeGreaterThan(rows.length);
    for (const r of rows) {
      const own = build.champions[slug]?.augments.find((a) => a.augmentId === r.augmentId && a.winRate != null && a.wins != null && a.games);
      const global = statsRows.find((g) => g.augmentId === r.augmentId && g.availability === "live")?.winRate ?? null;
      if (championSpecific) {
        // the champion's own WR or nothing: never the all-champion WR in its place
        expect(r).toEqual(own ? { augmentId: r.augmentId, scope: "champion", printed: pct(own.winRate!) } : { augmentId: r.augmentId, scope: "unavailable", printed: "—" });
      } else {
        expect(r).toEqual(global != null ? { augmentId: r.augmentId, scope: "global", printed: pct(global) } : { augmentId: r.augmentId, scope: "unavailable", printed: "—" });
      }
    }
    // an all-champion WR is printed only under the caption that says so
    expect(caption).toBe(rows.some((r) => r.scope === "global"));
    if (championSpecific) expect(caption).toBe(false);
  });

  test("prints no WR, no oracle score and no score breakdown with the kill switch off", async () => {
    vi.stubEnv("WASFUN_AUGMENT_STATS", "off");
    const { caption, rows, scored } = await rankedList("yasuo");
    // no ranked row (each carries a score and its breakdown), and no score anywhere else on the page
    expect(rows).toEqual([]);
    expect(scored).toEqual([]);
    expect(caption).toBe(false);
  });
});
