import { describe, expect, it } from "vitest";
import { parseRoleCatalog } from "./teamRoles";
import {
  MIN_GAMES,
  gamePerformance,
  parseTeammateRecords,
  scoreGames,
  teamLabels,
  teammateRows,
  type RecentGame,
  type TeammateScore,
} from "./teammates";

const catalog = parseRoleCatalog({
  roleBaseline: { front: 5000, damage: 2300, support: 50, cc: 1.8 },
  champions: [
    { id: 157, roles: { front: 6000, damage: 2400, support: 0, cc: 1.6, mix: null, gold: 1000, kda: 2.5 } },
    { id: 16, roles: { front: 3000, damage: 800, support: 1500, cc: 3.6, mix: null, gold: 700, kda: 4 } },
  ],
})!;

/** A 20-minute game: `scale` 1 plays exactly the champion's averages. */
const game = (championId: number, win: boolean, scale: number): RecentGame => {
  const roles = catalog.byId.get(championId)!;
  return {
    championId,
    win,
    durationSeconds: 1200,
    kills: 5 * scale,
    deaths: 4,
    assists: 5 * scale * (roles.kda! * 4 / 5 - 1),
    damage: roles.damage * 20 * scale,
    soaked: roles.front * 20 * scale,
    gold: roles.gold! * 20 * scale,
  };
};

describe("gamePerformance", () => {
  it("is zero for a game played exactly at the champion's averages, and sets a support against supports", () => {
    expect(gamePerformance(game(157, true, 1), catalog.byId.get(157), catalog.baseline)).toBeCloseTo(0, 5);
    // Soraka's 800 damage a minute is her average, not a weak game.
    expect(gamePerformance(game(16, false, 1), catalog.byId.get(16), catalog.baseline)).toBeCloseTo(0, 5);
    expect(gamePerformance(game(157, true, 2), catalog.byId.get(157), catalog.baseline)).toBeCloseTo(Math.log(2), 5);
  });

  it("caps a freak game, and falls back to the average champion for one the site has no numbers for", () => {
    const freak = { ...game(157, true, 1), damage: 10_000_000, soaked: 10_000_000, gold: 10_000_000, kills: 100 };
    expect(gamePerformance(freak, catalog.byId.get(157), catalog.baseline)).toBeCloseTo(1.2, 5);
    const unknown = { ...game(157, true, 1), championId: 999 };
    expect(gamePerformance(unknown, undefined, catalog.baseline)).not.toBeNull();
  });
});

describe("scoreGames", () => {
  it("is 50 for average play at half wins, and needs a few games", () => {
    const even = [game(157, true, 1), game(157, false, 1), game(16, true, 1), game(16, false, 1)];
    expect(scoreGames(even, catalog)?.score).toBe(50);
    expect(scoreGames(even.slice(0, MIN_GAMES - 1), catalog)).toBeNull();
  });

  it("rises with better games and more wins, and is pulled towards 50 by few games", () => {
    const strong = Array.from({ length: 16 }, () => game(157, true, 1.5));
    const weak = Array.from({ length: 16 }, () => game(157, false, 0.6));
    const strongScore = scoreGames(strong, catalog)!;
    expect(strongScore.score).toBeGreaterThan(80);
    expect(strongScore.score).toBeLessThanOrEqual(100);
    expect(scoreGames(weak, catalog)!.score).toBeLessThan(20);
    expect(scoreGames(strong.slice(0, 3), catalog)!.score).toBeLessThan(strongScore.score);
    expect(strongScore).toMatchObject({ games: 16, winRate: 100 });
    expect(strongScore.recent).toHaveLength(8);
  });
});

describe("teamLabels", () => {
  const score = (value: number): TeammateScore => ({ score: value, games: 10, winRate: 50, recent: [] });

  it("ranks the team from 大哥 (0) to 下等馬 (4), the best and the worst always at the ends", () => {
    const five = new Map([[0, score(60)], [1, score(72)], [2, score(40)], [3, score(55)], [4, score(30)]]);
    expect(Object.fromEntries(teamLabels(five))).toEqual({ 1: 0, 0: 1, 3: 2, 2: 3, 4: 4 });
    const three = new Map([[0, score(60)], [1, score(72)], [2, score(40)]]);
    expect(Object.fromEntries(teamLabels(three))).toEqual({ 1: 0, 0: 2, 2: 4 });
  });

  it("gives nobody a label with only one score to compare", () => {
    expect(teamLabels(new Map([[0, score(60)]])).size).toBe(0);
  });
});

describe("teammate records", () => {
  it("parses the app's rows, dropping broken games", () => {
    const rows = parseTeammateRecords([
      { cellId: 0, championId: 157, isSelf: false, name: "Alpha#TW2", hidden: false, games: [game(157, true, 1), { win: "yes" }] },
      { cellId: 1, championId: 16, isSelf: true, name: null, hidden: true, games: null },
      { cellId: "x" },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].games).toHaveLength(1);
    expect(rows[1]).toMatchObject({ hidden: true, games: null, isSelf: true });
    expect(parseTeammateRecords(null)).toEqual([]);
  });

  it("builds the table in cell order: hidden players and those still loading have no score", () => {
    const records = parseTeammateRecords([
      { cellId: 2, championId: 157, name: "C", hidden: false, games: Array.from({ length: 6 }, () => game(157, false, 0.7)) },
      { cellId: 0, championId: 157, name: "A", hidden: false, games: Array.from({ length: 6 }, () => game(157, true, 1.4)) },
      { cellId: 1, championId: 16, name: null, hidden: true, games: null },
      { cellId: 3, championId: 16, name: "D", hidden: false, games: null },
      { cellId: 4, championId: 16, name: "E", hidden: false, games: [game(16, true, 1)] },
    ]);
    const rows = teammateRows(records, catalog);
    expect(rows.map((row) => row.record.cellId)).toEqual([0, 1, 2, 3, 4]);
    expect(rows.map((row) => row.label)).toEqual([0, null, 4, null, null]);
    expect(rows[1].loading).toBe(false);
    expect(rows[3].loading).toBe(true);
    expect(rows[4].score).toBeNull();
  });
});
