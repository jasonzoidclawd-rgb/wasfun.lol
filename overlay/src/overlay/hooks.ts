import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { loadOverlayData, refreshOverlayData, type OverlayData } from "./data";
import type { LoadedOverlayData } from "./dataSource";
import { startDataRefresh } from "./dataRefresh";
import { GAME_DETECTION_EVENT, type GameDetection } from "./types";
import type { Viewport } from "./placement";

/** Latest payload of a Tauri event, seeded once from `seedCommand` if given. */
export function useTauriEvent<T>(event: string, seedCommand?: string): T | null {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let sawEvent = false;

    void listen<T>(event, (message) => {
      sawEvent = true;
      setValue(message.payload);
    })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {});

    if (seedCommand) {
      invoke<T>(seedCommand)
        .then((seed) => {
          if (!disposed && !sawEvent) setValue(seed);
        })
        .catch(() => {});
    }

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [event, seedCommand]);

  return value;
}

/**
 * The time (ms since the epoch), refreshed every `everyMs` while `running`.
 * Read in an interval, not while drawing, so a render stays repeatable; it is
 * 0 until the first tick and then stays at the last one.
 */
export function useClock(running: boolean, everyMs = 500): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(timer);
  }, [running, everyMs]);
  return now;
}

/**
 * How long after `decidedAt` (a `performance.now()` reading taken where the
 * state was set) the frame showing that state had been produced, in ms; null
 * until then, and for 0 (nothing decided). The frame callback is queued while
 * the change is committed, so it runs just before that frame is drawn, and the
 * task queued from it runs right after.
 */
export function usePaintTime(decidedAt: number): number | null {
  const [painted, setPainted] = useState<{ decidedAt: number; ms: number } | null>(null);
  useLayoutEffect(() => {
    if (!decidedAt) return;
    let channel: MessageChannel | undefined;
    const frame = requestAnimationFrame(() => {
      channel = new MessageChannel();
      channel.port1.onmessage = () => {
        setPainted({ decidedAt, ms: Math.max(0, Math.round(performance.now() - decidedAt)) });
        channel?.port1.close();
      };
      channel.port2.postMessage(null);
    });
    return () => {
      cancelAnimationFrame(frame);
      channel?.port1.close();
    };
  }, [decidedAt]);
  return painted && painted.decidedAt === decidedAt ? painted.ms : null;
}

/** Whether two command answers are the same data (they come from JSON). */
export function sameAnswer<T>(a: T | null, b: T | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/**
 * Result of a Tauri command, called now and then while `enabled`. null while
 * disabled, before the first answer, and whenever the call fails or has nothing.
 */
export function usePolledCommand<T>(
  command: string,
  intervalMs: number,
  enabled = true,
): T | null {
  const [value, setValue] = useState<T | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      let next: T | null = null;
      try {
        next = (await invoke<T | null>(command)) ?? null;
      } catch {
        // The game or client is not answering; try again next time.
      }
      if (cancelled) return;
      // The same answer keeps the same value, so the screen is not redrawn for it.
      setValue((previous) => (sameAnswer(previous, next) ? previous : next));
      timer = setTimeout(poll, intervalMs);
    };
    void poll();

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [command, intervalMs, enabled]);

  return enabled ? value : null;
}

/** A command that answers once; null until it has. */
export function useCommandOnce<T>(command: string): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let cancelled = false;
    invoke<T>(command)
      .then((answer) => {
        if (!cancelled) setValue(answer);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [command]);
  return value;
}

/** Cached/installed data first; newer downloads wait until the game ends. */
export function useOverlayData(): {
  data: OverlayData | null;
  loaded: LoadedOverlayData | null;
  error: string | null;
  updateWaiting: boolean;
} {
  const detection = useTauriEvent<GameDetection>(GAME_DETECTION_EVENT, "get_game_detection");
  const phase = detection?.phase ?? null;
  const latestPhase = useLatest(phase);
  const loop = useRef<ReturnType<typeof startDataRefresh> | null>(null);
  const [state, setState] = useState<{
    loaded: LoadedOverlayData | null; error: string | null; updateWaiting: boolean;
  }>({ loaded: null, error: null, updateWaiting: false });

  useEffect(() => {
    loop.current?.setPhase(phase);
  }, [phase]);

  useEffect(() => {
    let cancelled = false;
    loadOverlayData()
      .then((loaded) => {
        if (cancelled) return;
        setState({ loaded, error: null, updateWaiting: false });
        loop.current = startDataRefresh(loaded, latestPhase.current, refreshOverlayData,
          (next, updateWaiting) => setState({ loaded: next, error: null, updateWaiting }));
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            loaded: null,
            error: error instanceof Error ? error.message : "Failed to load overlay data",
            updateWaiting: false,
          });
        }
      });
    return () => {
      cancelled = true;
      loop.current?.dispose();
      loop.current = null;
    };
  }, [latestPhase]);

  return { ...state, data: state.loaded?.data ?? null };
}

function readViewport(): Viewport {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    pixelRatio: window.devicePixelRatio || 1,
  };
}

/** The overlay window's size, which follows the game window. */
export function useViewport(): Viewport {
  const [viewport, setViewport] = useState<Viewport>(readViewport);
  useEffect(() => {
    const update = () => setViewport(readViewport());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  return viewport;
}

/** The latest committed `value`, readable from callbacks without re-subscribing. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Flips on each occurrence of a Tauri event; starts off. */
export function useToggleOnEvent(event: string): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void listen(event, () => setOn((current) => !current))
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [event]);
  return on;
}
