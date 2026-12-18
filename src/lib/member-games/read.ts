import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
import type { RecapGame } from "./recap";

/**
 * One member's collected games (member_games), read with the service role.
 * Server-only, and called only after the page's member gate passed, with that
 * gate's own user id. Null when the table cannot be read, which the page shows
 * as a gap, never as "no games".
 */

const PAGE = 1000;
/** A page of the newest games past this is not read; the page says so. */
export const MAX_MEMBER_GAMES = 5000;

const COLUMNS = [
  "game_hash",
  "patch",
  "duration_seconds",
  "collected_at",
  "champion_slug",
  "augment_slugs",
  "item_ids",
  "won",
  "kills",
  "deaths",
  "assists",
  "damage_to_champions",
  "team_kills",
  "team_damage",
  "damage_rank",
  "damage_taken",
  "gold_earned",
  "champ_level",
  "double_kills",
  "triple_kills",
  "quadra_kills",
  "penta_kills",
  "largest_critical_strike",
  "picks",
].join(",");

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export async function readMemberGames(
  userId: string,
  deps: { fetch?: Fetcher } = {},
): Promise<{ games: RecapGame[]; truncated: boolean } | null> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) return null;
  const send = deps.fetch ?? fetch;
  try {
    const games: RecapGame[] = [];
    for (let offset = 0; offset < MAX_MEMBER_GAMES; offset += PAGE) {
      const url = new URL("/rest/v1/member_games", base);
      url.search = new URLSearchParams({
        select: COLUMNS,
        user_id: `eq.${userId}`,
        order: "collected_at.desc.nullslast,game_hash.asc",
        limit: String(PAGE),
        offset: String(offset),
      }).toString();
      const response = await send(url.toString(), {
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        headers: { ...supabaseServiceHeaders(key) },
      });
      if (!response.ok) return null;
      const page: unknown = await response.json();
      if (!Array.isArray(page)) return null;
      games.push(...(page as RecapGame[]));
      if (page.length < PAGE) return { games, truncated: false };
    }
    return { games, truncated: true };
  } catch {
    return null;
  }
}
