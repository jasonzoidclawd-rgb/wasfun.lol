import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import {
  computeChampionStrength,
  handleChampionStrength,
  STRENGTH_LIMIT,
  type ChampionsFile,
} from "../api/champion-strength";
import { resetRateLimits } from "../api/rate-limit";

const file: ChampionsFile = {
  patch: "26.21",
  scraped_at: "2026-10-27T06:43:40.625960+00:00",
  champions: [
    { slug: "hecarim", id: "120", tier: "S+", rank: 14, win_rate: 54.27, pick_rate: 11.04 },
    { slug: "garen", id: "86", tier: "B", rank: 90, win_rate: 49.96, pick_rate: null },
    { slug: "no-id", tier: "A", rank: 3, win_rate: 52, pick_rate: 3 },
    { slug: "no-tier", id: "5", rank: 3, win_rate: 52, pick_rate: 3 },
    { slug: "odd-tier", id: "6", tier: "D", rank: 3, win_rate: 52, pick_rate: 3 },
    { slug: "odd-rate", id: "7", tier: "A", rank: 1.5, win_rate: 520, pick_rate: "9" },
  ],
};

describe("computeChampionStrength", () => {
  test("keys champions by the client's id and rounds to one decimal", () => {
    const answer = computeChampionStrength(file);
    expect(answer.patch).toBe("26.21");
    expect(answer.updated).toBe("2026-10-27T06:43:40.625960+00:00");
    expect(answer.champions[0]).toEqual({ id: 120, slug: "hecarim", tier: "S+", rank: 14, wr: 54.3, pr: 11 });
    expect(answer.champions[1]).toEqual({ id: 86, slug: "garen", tier: "B", rank: 90, wr: 50, pr: null });
  });

  test("leaves out a champion that cannot be matched or graded and nulls a bad number", () => {
    const slugs = computeChampionStrength(file).champions.map((champion) => champion.slug);
    expect(slugs).toEqual(["hecarim", "garen", "odd-rate"]);
    expect(computeChampionStrength(file).champions[2]).toMatchObject({ rank: null, wr: null, pr: null });
  });

  test("covers the whole catalog the site ships", () => {
    const catalog = JSON.parse(
      readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8"),
    ) as ChampionsFile;
    const answer = computeChampionStrength(catalog);
    expect(answer.champions.length).toBe(catalog.champions?.length);
    expect(new Set(answer.champions.map((champion) => champion.id)).size).toBe(answer.champions.length);
  });
});

describe("handleChampionStrength", () => {
  beforeEach(resetRateLimits);
  const request = (address = "203.0.113.7") =>
    new Request("https://wasfun.lol/api/overlay/champion-strength", { headers: { "x-forwarded-for": address } });
  const deps = (champions = file) => ({ file: () => champions, now: () => 1_000 });

  test("answers the catalog, cacheable for a few minutes", async () => {
    const response = handleChampionStrength(request(), deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("max-age=600");
    const body = await response.json();
    expect(body.champions).toHaveLength(3);
  });

  test("503s when the file is missing or holds no usable champion", async () => {
    expect(handleChampionStrength(request(), { file: () => null }).status).toBe(503);
    expect(handleChampionStrength(request("203.0.113.8"), deps({ champions: [{ slug: "x" }] })).status).toBe(503);
  });

  test("limits one address and not the next", () => {
    for (let call = 0; call < STRENGTH_LIMIT.limit; call += 1) {
      expect(handleChampionStrength(request(), deps()).status).toBe(200);
    }
    const limited = handleChampionStrength(request(), deps());
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).not.toBeNull();
    expect(handleChampionStrength(request("203.0.113.9"), deps()).status).toBe(200);
  });
});
