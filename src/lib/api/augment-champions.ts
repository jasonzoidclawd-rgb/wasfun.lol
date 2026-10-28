import { readFileSync } from "node:fs";
import path from "node:path";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { localizedName, type LocalizedNameRecord } from "@/lib/i18n/localized-name";
import { augmentStatsDisabledResponse, augmentStatsEnabled } from "@/lib/stats/kill-switch";
import { loadAugmentStats } from "@/lib/augments/broadcast-stats";
import { SIGNED_IN_SHOWN, loadAugmentChampions, type AugmentChampions } from "@/lib/augments/augment-champions";
import { createClient } from "@/lib/supabase/server";

type Champ = LocalizedNameRecord & { slug: string; icon: string; tier?: string | null };

export type AugmentChampionRow = { slug: string; name: string; icon: string; tier: string | null; wr: number; lift: number };
export type AugmentChampionsResponse =
  | { available: false; reason: string }
  | { available: true; strong: AugmentChampionRow[]; weak: AugmentChampionRow[] };

export interface AugmentChampionsDeps {
  statsEnabled: () => boolean;
  /** "unknown" when the auth service did not answer: not the same as signed out */
  signedIn: () => Promise<"yes" | "no" | "unknown">;
  compute: (augmentId: string) => AugmentChampions;
  champions: () => Champ[];
}

/**
 * The longer strong / weak champion lists for an augment page. Any signed-in
 * account gets them (no membership: Jason 2026-10-28, "encourage a quick
 * sign-in to see more"); the page itself shows the short lists to everyone.
 */
export async function handleAugmentChampions(request: Request, deps: AugmentChampionsDeps): Promise<Response> {
  const headers = { "Cache-Control": "private, no-store" };
  if (!deps.statsEnabled()) return augmentStatsDisabledResponse();
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  const locale = url.searchParams.get("locale") ?? "en";
  if (!/^[A-Za-z0-9_]{1,80}$/.test(id)) return Response.json({ error: "bad-id" }, { status: 400, headers });

  const signed = await deps.signedIn();
  if (signed === "no") return Response.json({ error: "sign-in" }, { status: 401, headers });
  if (signed === "unknown") return Response.json({ error: "lookup-failed" }, { status: 403, headers });

  const result = deps.compute(id);
  if (!result.available) return Response.json({ available: false, reason: result.reason } satisfies AugmentChampionsResponse, { headers });
  const bySlug = new Map(deps.champions().map((c) => [c.slug, c]));
  const rows = (list: { slug: string; wr: number; lift: number }[]) =>
    list.flatMap((r) => {
      const c = bySlug.get(r.slug);
      return c ? [{ ...r, name: localizedName(c, locale), icon: c.icon, tier: c.tier ?? null }] : [];
    });
  return Response.json({ available: true, strong: rows(result.best), weak: rows(result.worst) } satisfies AugmentChampionsResponse, { headers });
}

export function createAugmentChampionsDeps(): AugmentChampionsDeps {
  return {
    statsEnabled: augmentStatsEnabled,
    signedIn: async () => {
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) return "no";
      try {
        const { data, error } = await (await createClient()).auth.getUser();
        if (data.user) return "yes";
        return isAuthRetryableFetchError(error) ? "unknown" : "no";
      } catch {
        return "unknown";
      }
    },
    compute: (id) => loadAugmentChampions(id, loadAugmentStats()?.byId.get(id)?.wr ?? null, SIGNED_IN_SHOWN),
    champions: () =>
      (JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8")) as { champions: Champ[] }).champions,
  };
}
