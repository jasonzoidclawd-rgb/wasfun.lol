import type { LoadedOverlayData, RefreshResult } from "./dataSource";
import type { GamePhase } from "./types";

export const DATA_REFRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = [5, 15, 60].map((minutes) => minutes * 60_000);
const GAME_ACTIVE: ReadonlySet<GamePhase> = new Set<GamePhase>(["gameStart", "inProgress", "reconnect"]);

/** Own the timer and held copy for one mounted data consumer. */
export function startDataRefresh(
  initial: LoadedOverlayData,
  initialPhase: GamePhase | null,
  refresh: (current: LoadedOverlayData) => Promise<RefreshResult>,
  changed: (loaded: LoadedOverlayData, updateWaiting: boolean) => void,
) {
  let current = initial;
  let pending: LoadedOverlayData | null = null;
  let phase = initialPhase;
  let gameActive = phase !== null && GAME_ACTIVE.has(phase);
  let failures = 0;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const apply = () => {
    // An unreadable phase is not evidence that a game ended.
    if (!pending || phase === null || phase === "unknown" ||
        GAME_ACTIVE.has(phase)) return;
    current = pending;
    pending = null;
    changed(current, false);
  };

  const tick = async () => {
    const result = await refresh(pending ?? current);
    if (disposed) return;
    if (result.status === "updated") {
      pending = result.loaded;
      apply();
      if (pending) changed(current, true);
    }
    const delay = result.status === "failed"
      ? RETRY_MS[failures++] ?? DATA_REFRESH_MS
      : DATA_REFRESH_MS;
    if (result.status !== "failed") failures = 0;
    timer = setTimeout(() => void tick(), delay);
  };
  void tick();

  return {
    setPhase(next: GamePhase | null) {
      if (disposed) return;
      // Detection also reports none when an active client stops answering.
      if (next === "none" && gameActive) return;
      phase = next;
      if (next !== null && next !== "unknown") {
        gameActive = GAME_ACTIVE.has(next);
      }
      apply();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
    },
  };
}
