import { readFileSync } from "node:fs";
import path from "node:path";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { augmentStatsDisabledResponse, augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { loadAugmentStats, loadSynergy, type Synergy } from "@/lib/augments/broadcast-stats";
import { requireActiveEntitlement } from "@/lib/entitlements/server";

type Champ = LocalizedNameRecord & { slug: string; icon: string };

export type SynergyResponse =
  | { available: false; reason: string }
  | { available: true; member: true; rows: { slug: string; name: string; icon: string; wr: number; lift: number; games: number }[] }
  | { available: true; member: false; count: number; teaser: { name: string; icon: string; wr: number; lift: number; games: number }[] };

export interface SynergyDeps {
  statsEnabled: () => boolean;
  synergy: (augmentId: string) => Synergy;
  globalWr: (augmentId: string) => number | null;
  isMember: () => Promise<boolean>;
  champions: () => Champ[];
}

/** Deterministic 0..1 from a string (FNV-1a + avalanche): stable teasers per augment. */
export function unit(s: string): number {
  let x = 2166136261;
  for (const ch of s) {
    x ^= ch.charCodeAt(0);
    x = Math.imul(x, 16777619);
  }
  x ^= x >>> 15;
  x = Math.imul(x, 0x2c1b3c6d);
  x ^= x >>> 12;
  x = Math.imul(x, 0x297a2d39);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

/**
 * Synergy for one augment. Members get the qualifying champions; everyone
 * else gets only how many there are, plus blurred teaser rows built from
 * champions that do NOT qualify, with made-up numbers — so unblurring the
 * teaser reveals nothing. The member gate runs on the server; the static
 * Augments page never carries synergy.
 */
export async function handleSynergy(request: Request, deps: SynergyDeps): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  if (!deps.statsEnabled()) return augmentStatsDisabledResponse();
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const locale = url.searchParams.get("locale") ?? "en";
  if (!/^[A-Za-z0-9_]{1,80}$/.test(id)) return Response.json({ error: "bad-id" }, { status: 400, headers });

  const syn = deps.synergy(id);
  if (!syn.available) return Response.json({ available: false, reason: syn.reason } satisfies SynergyResponse, { headers });

  const champs = deps.champions();
  const bySlug = new Map(champs.map((c) => [c.slug, c]));
  if (await deps.isMember()) {
    const rows = syn.rows.flatMap((r) => {
      const c = bySlug.get(r.slug);
      return c ? [{ ...r, name: localizedName(c, locale), icon: c.icon }] : [];
    });
    return Response.json({ available: true, member: true, rows } satisfies SynergyResponse, { headers });
  }

  const real = new Set(syn.rows.map((r) => r.slug));
  const base = deps.globalWr(id) ?? 50;
  const teaser = champs
    .filter((c) => !real.has(c.slug))
    .map((c) => [c, unit(`${c.slug}|${id}|pick`)] as const)
    .sort((a, b) => a[1] - b[1])
    .slice(0, syn.rows.length)
    .map(([c], i) => {
      const lift = Math.round((2.2 + unit(`${i}|${id}|lift`) * 5.6) * 10) / 10;
      return { name: localizedName(c, locale), icon: c.icon, wr: Math.round((base + lift) * 10) / 10, lift, games: Math.round(900 + unit(`${i}|${id}|games`) * 11000) };
    })
    .sort((a, b) => b.lift - a.lift);
  return Response.json({ available: true, member: false, count: syn.rows.length, teaser } satisfies SynergyResponse, { headers });
}

export function createSynergyDeps(): SynergyDeps {
  return {
    statsEnabled: augmentStatsEnabled,
    synergy: loadSynergy,
    globalWr: (id) => loadAugmentStats()?.byId.get(id)?.wr ?? null,
    isMember: async () => {
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return false;
      try {
        return (await requireActiveEntitlement()).ok;
      } catch {
        return false;
      }
    },
    champions: () =>
      (JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8")) as { champions: Champ[] }).champions,
  };
}
