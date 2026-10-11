import { useEffect, useMemo, useState } from "react";
import type { AbilityProfile } from "../scoring";
import { loadJson, type OverlayData } from "./data";
import { buildChampionEngine, type ChampionEngine } from "./engine";

/**
 * The scoring engine for one champion, built once its ability profile has
 * loaded (or turned out not to exist, which only drops the kit-fit term).
 */
export function useChampionEngine(
  data: OverlayData | null,
  championSlug: string | null,
): ChampionEngine | null {
  const [profiles, setProfiles] = useState<Record<string, AbilityProfile | null>>({});

  useEffect(() => {
    if (!championSlug || profiles[championSlug] !== undefined) return;
    let cancelled = false;
    loadJson<AbilityProfile>(`/data/abilities/${championSlug}.json`)
      .then((profile) => {
        if (!cancelled) setProfiles((current) => ({ ...current, [championSlug]: profile }));
      })
      .catch(() => {
        if (cancelled) return;
        console.warn(`ability profile unavailable for ${championSlug}; scoring without kit fit`);
        setProfiles((current) => ({ ...current, [championSlug]: null }));
      });
    return () => {
      cancelled = true;
    };
  }, [championSlug, profiles]);

  return useMemo(
    () => (data && championSlug ? buildChampionEngine(data, championSlug, profiles[championSlug]) : null),
    [data, championSlug, profiles],
  );
}
