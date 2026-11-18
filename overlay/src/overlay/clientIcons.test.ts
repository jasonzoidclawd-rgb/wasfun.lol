import { describe, expect, it } from "vitest";
import {
  askIcons,
  describeIcons,
  idsToAsk,
  iconStatus,
  newIconCache,
  nextRetryIn,
  retryAfterMs,
} from "./clientIcons";

const png = "data:image/png;base64,AAAA";

describe("icons asked of the League client", () => {
  it("keeps an answer, an icon or 'the client has none', and never asks for it again", async () => {
    const cache = newIconCache<string>();
    await askIcons(cache, ["3006", "3153"], async (id) => (id === "3006" ? png : null), 1_000);
    expect(cache.answers.get("3006")).toBe(png);
    expect(cache.answers.get("3153")).toBeNull();
    expect(idsToAsk(cache, ["3006", "3153", "3031"], 1_000)).toEqual(["3031"]);
  });

  it("does not take a failed ask for an answer: the id is asked again after a pause", async () => {
    const cache = newIconCache<string>();
    const unreachable = async () => {
      throw "the League client is not reachable";
    };
    await askIcons(cache, ["3006"], unreachable, 10_000);
    expect(cache.answers.has("3006")).toBe(false);
    expect(idsToAsk(cache, ["3006"], 10_000)).toEqual([]);
    expect(nextRetryIn(cache, ["3006"], 10_000)).toBe(retryAfterMs(1));
    expect(idsToAsk(cache, ["3006"], 10_000 + retryAfterMs(1))).toEqual(["3006"]);

    // The client is back: the same id is answered and the pause is forgotten.
    await askIcons(cache, ["3006"], async () => png, 20_000);
    expect(cache.answers.get("3006")).toBe(png);
    expect(cache.retries.size).toBe(0);
    expect(nextRetryIn(cache, ["3006"], 20_000)).toBeNull();
  });

  it("waits longer after each failure, up to a last step that repeats", () => {
    const steps = [1, 2, 3, 4, 5, 9].map(retryAfterMs);
    expect(steps).toEqual([2_000, 5_000, 15_000, 30_000, 30_000, 30_000]);
  });

  it("counts what was drawn, what the client has none for and what still waits, with the last error", async () => {
    const cache = newIconCache<string>();
    await askIcons(cache, ["a"], async () => png, 0);
    await askIcons(cache, ["b"], async () => null, 0);
    await askIcons(cache, ["c"], async () => Promise.reject(new Error("timed out")), 0);
    const status = iconStatus(cache, ["a", "b", "c", "d", "a"]);
    expect(status).toEqual({ wanted: 4, drawn: 1, without: 1, waiting: 2, lastError: "Error: timed out" });
    expect(describeIcons(status)).toBe("1 of 4 drawn, 1 the client has none for, 2 waiting (last error: Error: timed out)");
    expect(describeIcons(iconStatus(cache, []))).toBe("none asked for");
  });
});
