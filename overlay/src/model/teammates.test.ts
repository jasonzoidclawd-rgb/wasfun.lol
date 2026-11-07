import { describe, expect, it } from "vitest";
import { parseRoleCatalog } from "./teamRoles";
import {
  MIN_GAMES,
  buildBand,
  gameMeasures,
  labelForScore,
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
    {
      id: 157,
      roles: {
        front: 6000, damage: 2400, support: 0, cc: 1.6, mix: null, gold: 1000, kda: 2.5, share: 20,
        items: { finished: [3006, 3031, 3032, 3071, 3072, 3153, 6333, 123430], common: [3006, 3031, 3032, 123430] },
      },
    },
    { id: 16, roles: { front: 3000, damage: 800, support: 1500, cc: 3.6, mix: null, gold: 700, kda: 4, share: 8 } },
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
    items: [],
    // The game page read: their share is `scale` times the champion's.
    teamDamage: (roles.damage * 20 * 100) / roles.share!,
    support: roles.support * 20 * scale,
  };
};

describe("gameMeasures", () => {
  const measures = (g: RecentGame) => gameMeasures(g, catalog.byId.get(g.championId), catalog.baseline);

  it("is zero for a game played exactly at the champion's averages, and sets a support against supports", () => {
    expect(measures(game(157, true, 1)).damage).toBeCloseTo(0, 5);
    expect(measures(game(157, true, 1)).kda).toBeCloseTo(0, 5);
    // Soraka's 8% share and her healing are her average, not a weak game.
    expect(measures(game(16, false, 1)).damage).toBeCloseTo(0, 5);
  });

  it("judges damage by the share of the side's damage once the game page is read", () => {
    // Twice the champion's 20% share: 40% of the side's damage, whatever the game's pace.
    const doubled = { ...game(157, true, 1), teamDamage: game(157, true, 1).damage * 2.5 };
    expect(measures(doubled).damage).toBeCloseTo(Math.log(2), 5);
    const stomp = { ...game(157, true, 1), damage: 96_000, teamDamage: 480_000 };
    expect(measures(stomp).damage).toBeCloseTo(0, 5);
    // Not read yet: damage per minute stands in.
    expect(measures({ ...game(157, true, 2), teamDamage: null }).damage).toBeCloseTo(Math.log(2), 5);
  });

  it("holds a share within its cap, and an AFK game at the floor instead of leaving it out", () => {
    const solo = { ...game(157, true, 1), teamDamage: game(157, true, 1).damage };
    expect(measures(solo).damage).toBeCloseTo(0.7, 5);
    const afk = { ...game(157, false, 1), damage: 0, kills: 0, assists: 0 };
    expect(measures(afk).damage).toBeCloseTo(-0.7, 5);
    expect(measures(afk).kda).toBeCloseTo(-1.2, 5);
    const unknown = { ...game(157, true, 1), championId: 999 };
    expect(gameMeasures(unknown, undefined, catalog.baseline).damage).not.toBeNull();
  });

  it("weighs an enchanter's healing and shielding beside her share", () => {
    const healer = { ...game(16, true, 1), support: 1500 * 20 * Math.E };
    expect(measures(healer).damage).toBeCloseTo(0.5, 5);
  });
});

describe("buildBand", () => {
  const built = (items: number[]) => ({ ...game(157, true, 1), items });

  it("calls a player's builds 常規, 偏門 or 亂出 by how many finished items are in common builds", () => {
    const usual = Array.from({ length: 3 }, () => built([123430, 3031, 3032, 3006, 2003]));
    expect(buildBand(usual, catalog)).toBe(0);
    const odd = Array.from({ length: 3 }, () => built([123430, 3031, 3153, 6333]));
    expect(buildBand(odd, catalog)).toBe(1);
    const wild = Array.from({ length: 3 }, () => built([3071, 3072, 3153, 6333]));
    expect(buildBand(wild, catalog)).toBe(2);
  });

  it("counts Mayhem's copies of an item as the item, and says nothing from short games", () => {
    expect(buildBand(Array.from({ length: 3 }, () => built([223031, 223032, 3006])), catalog)).toBe(0);
    expect(buildBand(Array.from({ length: 6 }, () => built([3071, 3072])), catalog)).toBeNull();
    expect(buildBand([built([3071, 3072, 3153]), built([3071, 3072, 3153])], catalog)).toBeNull();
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
    expect(strongScore).toMatchObject({ games: 16, winRate: 100, share: { player: 30, champion: 20 } });
    expect(strongScore.recent).toHaveLength(8);
  });

  it("shows the share only once a game page is read, and the KDA over all the games", () => {
    const unread = Array.from({ length: 4 }, () => ({ ...game(157, true, 1), teamDamage: null }));
    expect(scoreGames(unread, catalog)).toMatchObject({ share: null, kda: 2.5, build: null });
  });
});

describe("teamLabels", () => {
  const score = (value: number): TeammateScore => ({
    score: value, games: 10, winRate: 50, recent: [], share: null, kda: 2, build: null,
  });

  it("ranks the team from 大哥 (0) to 下等馬 (4), the best and the worst always at the ends", () => {
    const five = new Map([[0, score(60)], [1, score(72)], [2, score(40)], [3, score(55)], [4, score(30)]]);
    expect(Object.fromEntries(teamLabels(five))).toEqual({ 1: 0, 0: 1, 3: 2, 2: 3, 4: 4 });
  });

  it("labels fewer than four scored players from their scores alone, so third of three is not 下等馬", () => {
    const three = new Map([[0, score(60)], [1, score(72)], [2, score(50)]]);
    expect(Object.fromEntries(teamLabels(three))).toEqual({ 1: 0, 0: 1, 2: 2 });
    expect(Object.fromEntries(teamLabels(new Map([[0, score(30)]])))).toEqual({ 0: 4 });
    expect([65, 64.9, 55, 45, 35, 34.9].map(labelForScore)).toEqual([0, 1, 1, 2, 3, 4]);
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
