import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { parseChampionStrength, type ChampionCatalog } from "../model/champSelect";

export type StrengthState =
  | { status: "loading" }
  | { status: "ready"; catalog: ChampionCatalog }
  | { status: "failed"; error: string };

/** Tries, and the wait between them. */
export const STRENGTH_ATTEMPTS = 3;
export const STRENGTH_RETRY_MS = 10_000;

/**
 * Every champion's tier and rates from wasfun.lol, asked once when the panel
 * opens (the start of champion select). Without them the panel still lists
 * the bench and the team, with no numbers.
 */
export function useChampionStrength(): StrengthState {
  const [state, setState] = useState<StrengthState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const load = async () => {
      attempt += 1;
      let error: string;
      try {
        const catalog = parseChampionStrength(await invoke<unknown>("fetch_champion_strength"));
        if (cancelled) return;
        if (catalog) {
          setState({ status: "ready", catalog });
          return;
        }
        error = "unexpected answer";
      } catch (failure) {
        if (cancelled) return;
        error = String(failure);
      }
      setState({ status: "failed", error });
      if (attempt < STRENGTH_ATTEMPTS) timer = setTimeout(load, STRENGTH_RETRY_MS);
    };
    void load();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  return state;
}
