import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { parseChampionRates, type ChampionRates } from "../model/reroll";

export type RatesState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; rates: ChampionRates }
  | { status: "failed"; error: string };

/** Tries per champion, and the wait between them. */
export const RATES_ATTEMPTS = 3;
export const RATES_RETRY_MS = 30_000;

/**
 * The champion's augment win and pick rates, asked of wasfun.lol once when the
 * champion is known (the start of a game), well before the first pick, so the
 * fetch adds nothing to how fast badges appear. Without them the badges show
 * the tier alone.
 */
export function useChampionRates(championSlug: string | null): RatesState {
  // The latest answer, with the champion it is for.
  const [answer, setAnswer] = useState<{
    slug: string;
    state: RatesState;
  } | null>(null);

  useEffect(() => {
    if (!championSlug) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const load = async () => {
      attempt += 1;
      let error: string;
      try {
        const body = await invoke<unknown>("fetch_champion_rates", {
          champion: championSlug,
        });
        const rates = parseChampionRates(body, championSlug);
        if (cancelled) return;
        if (rates) {
          setAnswer({ slug: championSlug, state: { status: "ready", rates } });
          return;
        }
        error = "unexpected answer";
      } catch (failure) {
        if (cancelled) return;
        error = String(failure);
      }
      setAnswer({ slug: championSlug, state: { status: "failed", error } });
      if (attempt < RATES_ATTEMPTS) timer = setTimeout(load, RATES_RETRY_MS);
    };
    void load();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [championSlug]);

  if (!championSlug) return { status: "idle" };
  return answer?.slug === championSlug ? answer.state : { status: "loading" };
}
