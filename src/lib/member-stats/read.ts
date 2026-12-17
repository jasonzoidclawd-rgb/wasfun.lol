import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
import type { ChampionBandRow, DamageShareRow, OfferRow, RecordRow } from "./build";

/**
 * Reads the member-stats snapshots (materialized views recomputed daily by
 * pg_cron, supabase/migrations/20261127_member_match_stats_snapshot.sql) with
 * the service role. Server-only, and called only after the page's member gate
 * passed. Each is read whole (a few thousand rows at most) and kept for an
 * hour per server process.
 * A view that cannot be read is null, which the page shows as a gap, never as
 * zero rows.
 */

export type MemberStatsRows = {
  bands: ChampionBandRow[] | null;
  offers: OfferRow[] | null;
  damage: DamageShareRow[] | null;
  records: RecordRow[] | null;
};

const VIEWS = {
  bands: "member_champion_bands_daily",
  offers: "member_augment_offer_counts_daily",
  damage: "member_augment_damage_share_daily",
  records: "member_match_records_daily",
} as const;

const TTL_MS = 60 * 60 * 1000;
const PAGE = 1000;
const MAX_ROWS = 50_000;
const cache = new Map<string, { at: number; rows: unknown[] }>();

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function readView<T>(view: string, deps: { fetch?: Fetcher; now?: number } = {}): Promise<T[] | null> {
  const now = deps.now ?? Date.now();
  const hit = cache.get(view);
  if (hit && now - hit.at < TTL_MS) return hit.rows as T[];
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  const send = deps.fetch ?? fetch;
  try {
    const rows: T[] = [];
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
      const url = new URL(`/rest/v1/${view}`, base);
      url.search = new URLSearchParams({ select: "*", limit: String(PAGE), offset: String(offset) }).toString();
      const response = await send(url.toString(), {
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
        headers: { ...supabaseServiceHeaders(key) },
      });
      if (!response.ok) return null;
      const page: unknown = await response.json();
      if (!Array.isArray(page)) return null;
      rows.push(...(page as T[]));
      if (page.length < PAGE) {
        cache.set(view, { at: now, rows });
        return rows;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Augment views are not read at all while the augment-statistics kill switch is off. */
export async function readMemberStats(augmentStats: boolean): Promise<MemberStatsRows> {
  const [bands, offers, damage, records] = await Promise.all([
    readView<ChampionBandRow>(VIEWS.bands),
    augmentStats ? readView<OfferRow>(VIEWS.offers) : Promise.resolve(null),
    augmentStats ? readView<DamageShareRow>(VIEWS.damage) : Promise.resolve(null),
    readView<RecordRow>(VIEWS.records),
  ]);
  return {
    bands,
    offers,
    damage,
    records: records?.map((r) => ({ ...r, value: Number(r.value) })) ?? null,
  };
}

export function clearMemberStatsCache() {
  cache.clear();
}
