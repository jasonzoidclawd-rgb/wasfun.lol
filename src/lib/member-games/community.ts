import { patchesWithData, pickPatch, recordBoards, type ChampionBandRow, type Named, type RecordBoard, type RecordRow } from "@/lib/member-stats/build";

// The recap a member sees before any game of their own is linked: the same
// story told about every game the overlay collected in the newest patch. It
// reads only the daily member-stats snapshots (src/lib/member-stats/read.ts),
// so it names no player and adds no query of its own.

export interface CommunityRecap {
  patch: string;
  /** Player rows in the patch's snapshot: ten for each collected game of five minutes or more. */
  playerGames: number;
  championsSeen: number;
  /** Most played first, by player rows. */
  champions: Array<Named & { games: number }>;
  records: RecordBoard[];
}

export const COMMUNITY_TOP_CHAMPIONS = 8;

/** Null when the snapshots are unread or hold no patch with enough games: a gap, not zeros. */
export function buildCommunityRecap(bands: ChampionBandRow[] | null, records: RecordRow[] | null, champions: Named[]): CommunityRecap | null {
  if (!bands) return null;
  const patch = pickPatch(patchesWithData(bands), undefined);
  if (!patch) return null;
  const bySlug = new Map(champions.map((c) => [c.slug, c]));
  const inPatch = bands.filter((r) => r.patch === patch && r.games > 0);
  const played = inPatch
    .flatMap((r) => {
      const champion = bySlug.get(r.champion_slug);
      return champion ? [{ ...champion, games: r.games }] : [];
    })
    .sort((a, b) => b.games - a.games || a.slug.localeCompare(b.slug));
  return {
    patch,
    playerGames: inPatch.reduce((sum, r) => sum + r.games, 0),
    championsSeen: inPatch.length,
    champions: played.slice(0, COMMUNITY_TOP_CHAMPIONS),
    records: records ? recordBoards(records, patch, champions) : [],
  };
}
