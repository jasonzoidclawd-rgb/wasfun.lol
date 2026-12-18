import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { OverlayBuilds } from "../model/builds";
import {
  type AugmentSetName,
  buildItemSets,
  importFollowUp,
  importKey,
  type ImportOutcome,
  type ItemSetImportState,
} from "../model/itemSet";

/** Tries per champion in champion select, and the wait between them. */
export const IMPORT_ATTEMPTS = 6;
export const IMPORT_RETRY_MS = 3000;
// One empty list, so leaving `augments` out never changes the sets between renders.
const NO_AUGMENTS: readonly AugmentSetName[] = [];

/**
 * Puts the champion's build paths into the League client as item sets while
 * `active` (ARAM Mayhem champion select), so the game's shop shows them on its
 * 建議 tab. The app side (item_sets.rs) does the writing and keeps the
 * player's own sets safe; this decides when to ask: once the champion and its
 * builds are known (the champion's play styles, then its key augments), again
 * if the client was not ready, and not again once the
 * sets are in for this champion and these builds.
 */
export function useItemSetImport(
  active: boolean,
  championId: number | null,
  builds: OverlayBuilds | null,
  /** The key augments to add a set for, after the play styles (itemSet.ts). */
  augments: readonly AugmentSetName[] = NO_AUGMENTS,
  /** The language of the set titles: the client's (uiLocale.tsx). */
  locale: string = navigator.language,
  /** Whether shop item-set writing is enabled in the tray. */
  enabled = true,
  /** True once in-game augment switches own the shop order so late imports don't clobber ★ sets. */
  paused = false,
): ItemSetImportState {
  const sets = useMemo(() => buildItemSets(builds, locale, augments), [builds, locale, augments]);
  const [progress, setProgress] = useState<{
    key: string;
    attempt: number;
    outcome: ImportOutcome;
  } | null>(null);
  // The champion and sets last written, so one match asks once; forgotten when
  // the match ends or the tray setting turns off.
  const done = useRef<string | null>(null);

  useEffect(() => {
    if (!active || !enabled) done.current = null;
  }, [active, enabled]);

  useEffect(() => {
    if (!active || !enabled || paused || championId === null || sets.length === 0) return;
    const key = importKey(championId, sets);
    if (done.current === key) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;

    const run = async () => {
      attempt += 1;
      let outcome: ImportOutcome;
      try {
        outcome = await invoke<ImportOutcome>("import_item_sets", { championId, sets });
      } catch {
        outcome = "writeFailed";
      }
      if (cancelled) return;
      const next = importFollowUp(outcome);
      if (next === "done") done.current = key;
      setProgress({ key, attempt, outcome });
      if (next === "retry" && attempt < IMPORT_ATTEMPTS) timer = setTimeout(run, IMPORT_RETRY_MS);
    };
    void run();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [active, enabled, paused, championId, sets]);

  if (!active) return { step: "idle" };
  if (!enabled) return { step: "answered", outcome: "disabled", sets: 0 };
  if (championId === null) return { step: "waiting", for: "champion" };
  if (sets.length === 0) return { step: "waiting", for: "builds" };
  const current = progress?.key === importKey(championId, sets) ? progress : null;
  if (current) return { step: "answered", outcome: current.outcome, sets: sets.length };
  return paused ? { step: "answered", outcome: "unchanged", sets: sets.length } : { step: "working", attempt: 1 };
}
