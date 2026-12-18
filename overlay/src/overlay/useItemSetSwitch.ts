import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { OverlayBuilds } from "../model/builds";
import {
  type AugmentSetName,
  buildItemSets,
  hasAugmentSet,
  hasAugmentSynergy,
  importFollowUp,
  importKey,
  type ImportOutcome,
} from "../model/itemSet";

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
 * build or item synergy for: rewrites the champion's item sets with that
 * augment's set first (marked ★) or synergy items attached to the top style,
 * through the app (item_sets_lcu.rs `switch_item_sets`).
 */
export function useItemSetSwitch(
  active: boolean,
  championId: number | null,
  builds: OverlayBuilds | null,
  augments: readonly AugmentSetName[],
  taken: readonly AugmentSetName[],
  /** The language of the set titles: the client's (uiLocale.tsx). */
  locale: string = navigator.language,
  /** Whether shop item-set writing is enabled in the tray. */
  enabled = true,
): ItemSetSwitch | null {
  const reversedTaken = useMemo(() => [...taken].reverse(), [taken]);
  const hasTakenUpdate = useMemo(
    () =>
      Boolean(
        builds &&
          (reversedTaken.some((augment) => hasAugmentSet(builds, augment.slug)) ||
            hasAugmentSynergy(builds, reversedTaken)),
      ),
    [builds, reversedTaken],
  );
  const activeUpdate = active && enabled && hasTakenUpdate;
  const sets = useMemo(
    () => (activeUpdate && builds ? buildItemSets(builds, locale, augments, reversedTaken) : []),
    [activeUpdate, builds, locale, augments, reversedTaken],
  );
  const [state, setState] = useState<{ key: string; outcome: ImportOutcome | null } | null>(null);
  // Forgotten when the game ends or the tray switch turns off.
  const done = useRef<string | null>(null);

  useEffect(() => {
    if (!active || !enabled) done.current = null;
  }, [active, enabled]);

  useEffect(() => {
    if (!activeUpdate || championId === null || sets.length === 0) return;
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
  }, [activeUpdate, championId, sets]);

  if (!activeUpdate || championId === null || sets.length === 0 || state === null) return null;
  if (state.key !== importKey(championId, sets)) return null;
  return { first: sets[0].title, outcome: state.outcome };
}
