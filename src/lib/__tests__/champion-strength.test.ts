import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, test } from "vitest";
import {
  championItems,
  championRoles,
  computeChampionStrength,
  createChampionStrengthDeps,
  handleChampionStrength,
  slimRolesFeed,
  STRENGTH_LIMIT,
  type ChampionsFile,
  type RolesFeed,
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

describe("roles: what each champion brings a team", () => {
  const profile = (over: Record<string, number> = {}) => ({
    gameDuration: 960,
    damageTaken: 32_000,
    damageSelfMitigated: 48_000,
    damageToChampions: 40_000,
    healsOnTeammates: 1_600,
    damageShieldedOnTeammates: 800,
    timeCcingOthers: 32,
    physicalDamageToChampions: 30_000,
    magicDamageToChampions: 9_000,
    trueDamageToChampions: 1_000,
    ...over,
  });

  test("turns a champion's game averages into per-minute rates and a damage-type split", () => {
    expect(championRoles(profile())).toEqual({
      front: 5000,
      damage: 2500,
      support: 150,
      cc: 2,
      mix: { physical: 75, magic: 23, true: 2 },
    });
  });

  test("carries the champion's gold per minute and KDA when the profile has them", () => {
    expect(championRoles({ ...profile(), goldEarned: 16_000, kda: 2.894 })).toMatchObject({ gold: 1000, kda: 2.89 });
    expect(championRoles(profile())).not.toHaveProperty("gold");
  });

  test("carries the champion's share of its team's damage when the profile has it", () => {
    expect(championRoles({ ...profile(), damageShare: 21.07 })).toMatchObject({ share: 21.1 });
    expect(championRoles({ ...profile(), damageShare: 0 })).not.toHaveProperty("share");
    expect(championRoles({ ...profile(), damageShare: 140 })).not.toHaveProperty("share");
  });

  test("lists a champion's finished items and the ones its common builds use", () => {
    const builds = {
      items: [{ item: "3031" }, { item: "123430" }, { item: "3006" }, { item: "6333" }, { item: "x" }],
      families: [
        { key: "crit", pickRate: 64, cores: [{ items: ["123430", "3031"] }] },
        { key: "ad", pickRate: 0.6, cores: [{ items: ["6333"] }] },
      ],
      slots: { "1": [{ item: "3006", pickRate: 21 }, { item: "6333", pickRate: 2 }], "4": [{ item: "6333", pickRate: 40 }] },
    };
    expect(championItems(builds)).toEqual({ finished: [3006, 3031, 6333, 123430], common: [3006, 3031, 123430] });
    expect(championItems({ items: [] })).toBeNull();
    expect(championItems(null)).toBeNull();
    const answer = computeChampionStrength(file, { champions: { hecarim: { pickRate: 1, profile: profile(), builds } } });
    expect(answer.champions[0].roles?.items?.common).toEqual([3006, 3031, 123430]);
  });

  test("leaves the split out when the provider does not give it, and the roles without a game length", () => {
    const { physicalDamageToChampions, magicDamageToChampions, trueDamageToChampions, ...unsplit } = profile();
    void physicalDamageToChampions;
    void magicDamageToChampions;
    void trueDamageToChampions;
    expect(championRoles(unsplit)?.mix).toBeNull();
    expect(championRoles(profile({ gameDuration: 0 }))).toBeNull();
    expect(championRoles({ ...profile(), damageTaken: "x" } as unknown as Record<string, unknown>)).toBeNull();
    expect(championRoles(null)).toBeNull();
  });

  test("sets each champion's roles beside its tier and the pick-weighted average champion at the top", () => {
    const feed: RolesFeed = {
      champions: {
        hecarim: { pickRate: 3, profile: profile() },
        garen: { pickRate: 1, profile: profile({ damageTaken: 64_000, timeCcingOthers: 0 }) },
      },
    };
    const answer = computeChampionStrength(file, feed);
    expect(answer.champions[0].roles).toMatchObject({ front: 5000, cc: 2 });
    expect(answer.champions[1].roles).toMatchObject({ front: 7000, cc: 0 });
    expect(answer.champions[2].roles).toBeUndefined();
    // (3 × 5000 + 1 × 7000) / 4, (3 × 2 + 0) / 4
    expect(answer.roleBaseline).toEqual({ front: 5500, damage: 2500, support: 150, cc: 1.5 });
  });

  test("a feed without profiles (AramHex) adds nothing", () => {
    const answer = computeChampionStrength(file, { champions: { hecarim: { pickRate: 3, profile: null } } });
    expect(answer.roleBaseline).toBeUndefined();
    expect(answer.champions.every((champion) => champion.roles === undefined)).toBe(true);
    expect(computeChampionStrength(file)).toEqual(computeChampionStrength(file, null));
  });

  test("the shipped feed gives most champions roles", () => {
    const feed = JSON.parse(
      readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"),
    ) as RolesFeed;
    const catalog = JSON.parse(
      readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8"),
    ) as ChampionsFile;
    const answer = computeChampionStrength(catalog, feed);
    if (!answer.roleBaseline) {
      // only a gap release without profiles may lack them; ARAMKit carries profiles
      expect((feed as { provenance?: { provider?: string } }).provenance?.provider).not.toBe("aramkit");
      return;
    }
    const withRoles = answer.champions.filter((champion) => champion.roles).length;
    expect(withRoles / answer.champions.length).toBeGreaterThan(0.9);
  });

  test("the server's cached feed keeps the builds, so teammates' item lists survive", () => {
    const full = JSON.parse(
      readFileSync(path.join(process.cwd(), "data", "internal", "champion-build-feed.json"), "utf-8"),
    ) as RolesFeed;
    const catalog = JSON.parse(
      readFileSync(path.join(process.cwd(), "public", "data", "champions.json"), "utf-8"),
    ) as ChampionsFile;
    const cached = createChampionStrengthDeps().feed?.() ?? null;
    expect(computeChampionStrength(catalog, cached)).toEqual(computeChampionStrength(catalog, full));
    const answer = computeChampionStrength(catalog, cached);
    if (!answer.roleBaseline) {
      expect((full as { provenance?: { provider?: string } }).provenance?.provider).not.toBe("aramkit");
      return;
    }
    const withItems = answer.champions.filter((champion) => champion.roles?.items).length;
    expect(withItems / answer.champions.length).toBeGreaterThan(0.9);
  });

  test("slimming a feed changes no champion's roles", () => {
    const builds = {
      items: [{ item: "3031", extra: 1 }, { item: "6333" }],
      families: [{ key: "crit", pickRate: 64, games: 9, cores: [{ items: ["3031"], winRate: 51 }] }],
      slots: { "1": [{ item: "6333", pickRate: 21 }], "5": [{ item: "1", pickRate: 90 }] },
    };
    const feed: RolesFeed = { champions: { hecarim: { pickRate: 1, profile: profile(), builds } } };
    expect(computeChampionStrength(file, slimRolesFeed(feed))).toEqual(computeChampionStrength(file, feed));
  });
});
