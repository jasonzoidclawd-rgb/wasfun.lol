import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { OverlayBuilds } from "../model/builds";
import { type AugmentSetName, buildItemSets, hasAugmentSet, importFollowUp, importKey, type ImportOutcome } from "../model/itemSet";

/** Tries per switch, and the wait between them. */
export const SWITCH_ATTEMPTS = 3;
export const SWITCH_RETRY_MS = 2000;

/** The last switch asked for this game: the set put first, and what the app answered. */
export interface ItemSetSwitch {
  first: string;
  outcome: ImportOutcome | null;
}

/**
 * In an ARAM Mayhem game, once the player takes an augment the builds carry a
 * build for (its play route's core when the champion has routes, model/itemSet.ts): rewrites the champion's item sets with that augment's set first,
 * marked ★ (model/itemSet.ts), through the app (item_sets_lcu.rs
 * switch_item_sets), which only rewrites the list champion select wrote to.
 * `taken` is in pick order; the latest taken augment with a build goes first.
 * Asks once per new order; null until there is one.
 */
export function useItemSetSwitch(
  active: boolean,
  championId: number | null,
  builds: OverlayBuilds | null,
  augments: readonly AugmentSetName[],
  taken: readonly AugmentSetName[],
  /** The language of the set titles: the client's (uiLocale.tsx). */
  locale: string = navigator.language,
): ItemSetSwitch | null {
  const withBuild = useMemo(
    () => (builds ? [...taken].reverse().filter((augment) => hasAugmentSet(builds, augment.slug)) : []),
    [builds, taken],
  );
  const sets = useMemo(
    () => (withBuild.length ? buildItemSets(builds, locale, augments, withBuild) : []),
    [builds, locale, augments, withBuild],
  );
  const [state, setState] = useState<{ key: string; outcome: ImportOutcome | null } | null>(null);
  // Forgotten when the game ends: champion select writes the list again, so
  // the same champion and augment next game must switch again (as useItemSetImport).
  const done = useRef<string | null>(null);

  useEffect(() => {
    if (!active) done.current = null;
  }, [active]);

  useEffect(() => {
    if (!active || championId === null || sets.length === 0) return;
    const key = importKey(championId, sets);
    if (done.current === key) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    setState({ key, outcome: null });
    const run = async () => {
      attempt += 1;
      let outcome: ImportOutcome;
      try {
        outcome = await invoke<ImportOutcome>("switch_item_sets", { championId, sets });
      } catch {
        outcome = "writeFailed";
      }
      if (cancelled) return;
      const next = importFollowUp(outcome);
      if (next !== "retry" || attempt >= SWITCH_ATTEMPTS) done.current = key;
      setState({ key, outcome });
      if (next === "retry" && attempt < SWITCH_ATTEMPTS) timer = setTimeout(run, SWITCH_RETRY_MS);
    };
    void run();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, championId, sets]);

  if (!active || championId === null || sets.length === 0 || state === null) return null;
  if (state.key !== importKey(championId, sets)) return null;
  return { first: sets[0].title, outcome: state.outcome };
}
