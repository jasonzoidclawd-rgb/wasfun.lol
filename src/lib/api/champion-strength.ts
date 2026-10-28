import { readFileSync } from "node:fs";
import path from "node:path";
import { checkRateLimit } from "./rate-limit";

/**
 * GET /api/overlay/champion-strength — every champion's tier, win rate and
 * pick rate for the desktop overlay's champion select panel, which sets the
 * player's champion against the bench and adds up their team. The same
 * numbers the champions page shows everyone (public/data/champions.json),
 * trimmed to what the panel draws and keyed by Riot's champion id, the number
 * the League client reports. It lives under /api/overlay/ so everything the
 * overlay calls sits behind one path; the public Data API stays where it is.
 */

type CatalogChampion = {
  slug?: unknown;
  id?: unknown;
  tier?: unknown;
  rank?: unknown;
  win_rate?: unknown;
  pick_rate?: unknown;
};
export type ChampionsFile = { patch?: unknown; scraped_at?: unknown; champions?: CatalogChampion[] };

export type ChampionStrength = {
  /** Riot's champion key, as the client reports it in champion select. */
  id: number;
  slug: string;
  /** The site's tier letter: S+, S, A, B or C. */
  tier: string;
  rank: number | null;
  /** Percent, one decimal. */
  wr: number | null;
  pr: number | null;
};

export type ChampionStrengthAnswer = {
  patch: string | null;
  updated: string | null;
  champions: ChampionStrength[];
};

export const STRENGTH_LIMIT = { limit: 30, windowMs: 10 * 60_000 };
const TIERS = new Set(["S+", "S", "A", "B", "C"]);

const round1 = (value: number) => Math.round(value * 10) / 10;
const percent = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? round1(value) : null;

/** Champions with a client id and a tier; a row without either cannot be matched or graded. */
export function computeChampionStrength(file: ChampionsFile): ChampionStrengthAnswer {
  const champions: ChampionStrength[] = [];
  for (const row of file.champions ?? []) {
    const id = typeof row.id === "string" ? Number(row.id) : row.id;
    if (typeof row.slug !== "string" || !Number.isInteger(id) || (id as number) <= 0) continue;
    if (typeof row.tier !== "string" || !TIERS.has(row.tier)) continue;
    champions.push({
      id: id as number,
      slug: row.slug,
      tier: row.tier,
      rank: typeof row.rank === "number" && Number.isInteger(row.rank) ? row.rank : null,
      wr: percent(row.win_rate),
      pr: percent(row.pick_rate),
    });
  }
  return {
    patch: typeof file.patch === "string" ? file.patch : null,
    updated: typeof file.scraped_at === "string" ? file.scraped_at : null,
    champions,
  };
}

export interface ChampionStrengthDeps {
  file: () => ChampionsFile | null;
  now?: () => number;
}

function clientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export function handleChampionStrength(request: Request, deps: ChampionStrengthDeps): Response {
  const verdict = checkRateLimit(`champion-strength:${clientAddress(request)}`, {
    ...STRENGTH_LIMIT,
    now: deps.now?.(),
  });
  if (!verdict.allowed) {
    return Response.json(
      { error: "rate-limited" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": String(verdict.retryAfterSeconds) } },
    );
  }
  const file = deps.file();
  const answer = file ? computeChampionStrength(file) : null;
  if (!answer || answer.champions.length === 0) {
    return Response.json({ error: "no-champions" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  // The data changes with the twice-daily refresh; a cached answer is at most minutes behind it.
  return Response.json(answer, {
    headers: { "Cache-Control": "public, max-age=600, s-maxage=600, stale-while-revalidate=3600" },
  });
}

export function createChampionStrengthDeps(): ChampionStrengthDeps {
  return {
    file: () => {
      try {
        // A literal path: Vercel's file tracer bundles only what it can resolve.
        return JSON.parse(
          readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8"),
        ) as ChampionsFile;
      } catch {
        return null;
      }
    },
  };
}
