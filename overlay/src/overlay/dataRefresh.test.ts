import { afterEach, describe, expect, it, vi } from "vitest";
import { startDataRefresh, DATA_REFRESH_MS } from "./dataRefresh";
import type { LoadedOverlayData, RefreshResult } from "./dataSource";
import type { GamePhase } from "./types";

const current = { version: { patch: "26.21", scrapedAt: "2026-11-03T10:00:00Z" }, source: "cached", data: {} } as LoadedOverlayData;
const newer = { ...current, version: { ...current.version, patch: "26.22" }, source: "fresh" } as LoadedOverlayData;
const minute = 60_000;
afterEach(() => vi.useRealTimers());

function setup(phase: GamePhase | null = "lobby") {
  vi.useFakeTimers();
  const refresh = vi.fn< (data: LoadedOverlayData) => Promise<RefreshResult>>()
    .mockResolvedValue({ status: "failed" });
  const changed = vi.fn();
  const loop = startDataRefresh(current, phase, refresh, changed);
  return { refresh, changed, loop };
}

describe("data refresh lifecycle", () => {
  it("retries failures after 5, 15, 60 minutes, then stays on six hours", async () => {
    const { refresh, loop } = setup();
    await vi.advanceTimersByTimeAsync(0);
    let calls = 1;
    for (const delay of [5 * minute, 15 * minute, 60 * minute, DATA_REFRESH_MS, DATA_REFRESH_MS]) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(refresh).toHaveBeenCalledTimes(calls);
      await vi.advanceTimersByTimeAsync(1);
      expect(refresh).toHaveBeenCalledTimes(++calls);
    }
    loop.dispose();
  });

  it.each(["unchanged", "updated"] as const)("a successful %s answer resets failures and keeps six hours", async (status) => {
    const { refresh, loop } = setup();
    await vi.advanceTimersByTimeAsync(0);
    refresh.mockResolvedValueOnce(status === "updated" ? { status, loaded: newer } : { status });
    await vi.advanceTimersByTimeAsync(5 * minute);
    await vi.advanceTimersByTimeAsync(DATA_REFRESH_MS - 1);
    expect(refresh).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(refresh).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(5 * minute);
    expect(refresh).toHaveBeenCalledTimes(4);
    loop.dispose();
  });

  it.each<GamePhase | null>(["inProgress", "reconnect", "gameStart", "unknown", null])("holds during %s and applies at the next non-game phase", async (phase) => {
    const { refresh, changed, loop } = setup(phase);
    refresh.mockResolvedValue({ status: "updated", loaded: newer });
    await vi.advanceTimersByTimeAsync(5 * minute);
    expect(changed).toHaveBeenLastCalledWith(current, true);
    loop.setPhase("unknown");
    expect(changed).toHaveBeenLastCalledWith(current, true);
    loop.setPhase("endOfGame");
    expect(changed).toHaveBeenLastCalledWith(newer, false);
    loop.dispose();
  });

  it("does not treat a lost client session as the end of an active game", async () => {
    const { refresh, changed, loop } = setup("inProgress");
    refresh.mockResolvedValue({ status: "updated", loaded: newer });
    await vi.advanceTimersByTimeAsync(5 * minute);
    loop.setPhase("unknown");
    loop.setPhase("none");
    loop.setPhase("inProgress");
    expect(changed).toHaveBeenLastCalledWith(current, true);
    loop.setPhase("champSelect");
    expect(changed).toHaveBeenLastCalledWith(newer, false);
    loop.dispose();
  });

  it.each<GamePhase>(["champSelect", "none"])("applies immediately in %s before a game", async (phase) => {
    const { refresh, changed, loop } = setup(phase);
    refresh.mockResolvedValue({ status: "updated", loaded: newer });
    await vi.advanceTimersByTimeAsync(5 * minute);
    expect(changed).toHaveBeenLastCalledWith(newer, false);
    loop.dispose();
  });

  it("uses the phase at completion and compares later downloads with the held copy", async () => {
    const { refresh, changed, loop } = setup();
    let resolve!: (value: RefreshResult) => void;
    refresh.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    await vi.advanceTimersByTimeAsync(5 * minute);
    loop.setPhase("inProgress");
    resolve({ status: "updated", loaded: newer });
    await vi.advanceTimersByTimeAsync(0);
    expect(changed).toHaveBeenLastCalledWith(current, true);
    await vi.advanceTimersByTimeAsync(DATA_REFRESH_MS);
    expect(refresh).toHaveBeenLastCalledWith(newer);
    loop.dispose();
  });

  it("ignores an in-flight answer after disposal and cancels timers", async () => {
    const { refresh, changed, loop } = setup();
    loop.dispose();
    await vi.advanceTimersByTimeAsync(DATA_REFRESH_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalled();
  });
});
