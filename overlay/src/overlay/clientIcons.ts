import { useEffect, useState } from "react";

/** What the League client answered for one icon: a `data:` URL, or null when it has none. */
export type IconAnswer = string | null;

/**
 * Icons asked of the client, for the life of the window. An answer (an icon,
 * or "the client has none") is final. A failed ask (the client not reachable,
 * busy loading the game, timed out) is not an answer: it is asked again after
 * a pause, so one bad moment never leaves a tile bare for the whole game.
 */
export interface IconCache<K> {
  answers: Map<K, IconAnswer>;
  retries: Map<K, { attempts: number; at: number; error: string }>;
}

export function newIconCache<K>(): IconCache<K> {
  return { answers: new Map(), retries: new Map() };
}

/** Pause before asking again after the nth failed ask (1-based); the last step repeats. */
const RETRY_AFTER_MS = [2_000, 5_000, 15_000, 30_000];

export function retryAfterMs(attempts: number): number {
  return RETRY_AFTER_MS[Math.min(Math.max(attempts, 1), RETRY_AFTER_MS.length) - 1];
}

/** The ids not answered yet and not waiting out a pause. */
export function idsToAsk<K>(cache: IconCache<K>, ids: readonly K[], now: number): K[] {
  return ids.filter((id) => !cache.answers.has(id) && (cache.retries.get(id)?.at ?? 0) <= now);
}

/** Milliseconds until the first paused id may be asked again; null when none is waiting. */
export function nextRetryIn<K>(cache: IconCache<K>, ids: readonly K[], now: number): number | null {
  const times = ids
    .filter((id) => !cache.answers.has(id))
    .map((id) => cache.retries.get(id)?.at)
    .filter((at): at is number => at !== undefined);
  return times.length ? Math.max(0, Math.min(...times) - now) : null;
}

/** Asks for each id once, recording the answer, or the failure and when to try again. */
export async function askIcons<K>(
  cache: IconCache<K>,
  ids: readonly K[],
  ask: (id: K) => Promise<IconAnswer>,
  now: number,
): Promise<void> {
  await Promise.all(
    ids.map(async (id) => {
      try {
        cache.answers.set(id, (await ask(id)) ?? null);
        cache.retries.delete(id);
      } catch (error) {
        const attempts = (cache.retries.get(id)?.attempts ?? 0) + 1;
        cache.retries.set(id, { attempts, at: now + retryAfterMs(attempts), error: String(error) });
      }
    }),
  );
}

export interface IconStatus {
  wanted: number;
  drawn: number;
  /** The client answered that it has no icon for these. */
  without: number;
  /** Not answered yet (being asked, or paused after a failed ask). */
  waiting: number;
  lastError: string | null;
}

export function iconStatus<K>(cache: IconCache<K>, ids: readonly K[]): IconStatus {
  const unique = [...new Set(ids)];
  let drawn = 0;
  let without = 0;
  let waiting = 0;
  let lastError: string | null = null;
  for (const id of unique) {
    const answer = cache.answers.get(id);
    if (answer) drawn += 1;
    else if (answer === null) without += 1;
    else {
      waiting += 1;
      lastError = cache.retries.get(id)?.error ?? lastError;
    }
  }
  return { wanted: unique.length, drawn, without, waiting, lastError };
}

/** One diagnostics line: what became of the icons asked for. */
export function describeIcons(status: IconStatus | null | undefined): string {
  if (!status || status.wanted === 0) return "none asked for";
  const parts = [`${status.drawn} of ${status.wanted} drawn`];
  if (status.without) parts.push(`${status.without} the client has none for`);
  if (status.waiting) parts.push(`${status.waiting} waiting${status.lastError ? ` (last error: ${status.lastError})` : ""}`);
  return parts.join(", ");
}

/**
 * The answers for `ids` (an icon, or null for none), asking the client for
 * the ones not answered yet and again, after a pause, for the ones it could
 * not answer. Until an icon arrives the caller draws a plain tile.
 */
export function useClientIcons<K extends string | number>(
  cache: IconCache<K>,
  ids: readonly K[],
  ask: (id: K) => Promise<IconAnswer>,
): ReadonlyMap<K, IconAnswer> {
  const [icons, setIcons] = useState<ReadonlyMap<K, IconAnswer>>(() => new Map(cache.answers));
  const [wake, setWake] = useState(0);
  const key = JSON.stringify([...new Set(ids)].sort());

  useEffect(() => {
    const wanted = JSON.parse(key) as K[];
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = () => {
      const wait = nextRetryIn(cache, wanted, Date.now());
      if (wait !== null) timer = setTimeout(() => setWake((n) => n + 1), wait);
    };
    const toAsk = idsToAsk(cache, wanted, Date.now());
    if (toAsk.length === 0) {
      pause();
    } else {
      void askIcons(cache, toAsk, ask, Date.now()).then(() => {
        if (cancelled) return;
        setIcons(new Map(cache.answers));
        pause();
      });
    }
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [key, wake, cache, ask]);

  return icons;
}
