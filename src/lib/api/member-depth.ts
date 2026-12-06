import { readFileSync } from "node:fs";
import path from "node:path";
import { requireActiveEntitlement, type RequireEntitlementResult } from "@/lib/entitlements/server";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { augmentStatsDisabledResponse, augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { augmentHighRates, type BracketFeed } from "@/lib/stats/aramkit-extras";
import { loadBuildFeed } from "@/lib/data/build-feed";
import { PICK_MIN_GAMES } from "@/lib/augments/pick-stages";
import { loadAugmentChampions, type PickRound } from "@/lib/augments/augment-champions";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { loadChampionStatsDetail } from "@/lib/champions/champion-stats-detail";

/**
 * Member depth (owner decision 2026-12-06, monetization plan phase M3): the
 * numbers a static page no longer carries. Served only here, to an active
 * member, vip or trial entitlement, never cached, and closed by the augment
 * stats kill switch like every other augment-stats surface.
 *
 * - highRank: the provider's high-rank bracket (ARAMKit) against all ranks
 * - rounds: win rate and share of picks at each pick round
 * - combos: every combo letter for the augment or champion, S to C. The
 *   letters come from data/internal/combos.json, which scores a champion's
 *   kit against the augment (refs "mechanical" / "ability-fit"): our own
 *   reading, unverified against games, and labelled so on the page.
 */
export type ComboRow = { champion?: string; augment?: string; name: string; tier: "S" | "A" | "B" | "C" };
export type AugmentDepth = {
  highRank: { wr: number; allWr: number; delta: number } | null;
  rounds: PickRound[];
  combos: ComboRow[];
};
export type ChampionDepth = {
  highRank: { wr: number; pr: number | null; tier: string | null } | null;
  combos: ComboRow[];
};

export interface MemberDepthDeps {
  statsEnabled: () => boolean;
  gate: () => Promise<RequireEntitlementResult>;
  augment: (id: string, locale: string) => AugmentDepth | null;
  champion: (slug: string, locale: string) => ChampionDepth | null;
}

const HEADERS = { "Cache-Control": "private, no-store" };
const KEY = { augment: /^[A-Za-z0-9_]{1,80}$/, champion: /^[a-z0-9-]{1,40}$/ };

export async function handleMemberDepth(kind: "augment" | "champion", key: string, request: Request, deps: MemberDepthDeps): Promise<Response> {
  if (!deps.statsEnabled()) return augmentStatsDisabledResponse();
  if (!KEY[kind].test(key)) return Response.json({ error: "bad-key" }, { status: 400, headers: HEADERS });
  const gate = await deps.gate().catch(() => ({ ok: false as const, status: 403 as const, reason: "lookup-failed" }));
  if (!gate.ok) return Response.json({ error: gate.reason }, { status: gate.status, headers: HEADERS });
  const locale = new URL(request.url).searchParams.get("locale") ?? "en";
  const body = kind === "augment" ? deps.augment(key, locale) : deps.champion(key, locale);
  if (!body) return Response.json({ error: "not-found" }, { status: 404, headers: HEADERS });
  return Response.json(body, { headers: HEADERS });
}

type Combo = { champion: string; augmentSlug: string; tier: string };
type Named = LocalizedNameRecord & { slug: string };
const TIERS = ["S", "A", "B", "C"] as const;
const isTier = (t: string): t is ComboRow["tier"] => (TIERS as readonly string[]).includes(t);
const byTier = (a: ComboRow, b: ComboRow) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.name.localeCompare(b.name);

function readJson<T>(...parts: string[]): T {
  return JSON.parse(readFileSync(path.join(process.cwd(), ...parts), "utf-8")) as T;
}
const combos = () => readJson<{ combos: Combo[] }>("data", "internal", "combos.json").combos;
const augments = () => readJson<{ augments: (Named & { augmentId?: string })[] }>("public", "data", "augments.json").augments;
const champions = () => readJson<{ champions: Named[] }>("public", "data", "champions.json").champions;

export function createMemberDepthDeps(): MemberDepthDeps {
  return {
    statsEnabled: augmentStatsEnabled,
    gate: () => requireActiveEntitlement(),
    augment: (id, locale) => {
      const augment = augments().find((a) => a.augmentId === id);
      if (!augment) return null;
      const wr = loadAugmentStats()?.byId.get(id)?.wr ?? null;
      const feed = loadBuildFeed<BracketFeed>();
      const high = feed ? augmentHighRates(feed, PICK_MIN_GAMES).get(id) : undefined;
      const who = loadAugmentChampions(id, wr);
      const names = new Map(champions().map((c) => [c.slug, localizedName(c, locale)]));
      return {
        highRank: high ? { wr: high.wr, allWr: high.all, delta: Math.round((high.wr - high.all) * 100) / 100 } : null,
        rounds: who.available ? who.rounds : [],
        combos: combos()
          .filter((c) => c.augmentSlug === augment.slug && isTier(c.tier) && names.has(c.champion))
          .map((c) => ({ champion: c.champion, name: names.get(c.champion)!, tier: c.tier as ComboRow["tier"] }))
          .sort(byTier),
      };
    },
    champion: (slug, locale) => {
      if (!champions().some((c) => c.slug === slug)) return null;
      const high = loadChampionStatsDetail(slug).performance?.high ?? null;
      const augmentNames = new Map(augments().map((a) => [a.slug, localizedName(a, locale)]));
      return {
        highRank: high ? { wr: high.wr, pr: high.pr, tier: high.tier } : null,
        combos: combos()
          .filter((c) => c.champion === slug && isTier(c.tier) && augmentNames.has(c.augmentSlug))
          .map((c) => ({ augment: c.augmentSlug, name: augmentNames.get(c.augmentSlug)!, tier: c.tier as ComboRow["tier"] }))
          .sort(byTier),
      };
    },
  };
}
