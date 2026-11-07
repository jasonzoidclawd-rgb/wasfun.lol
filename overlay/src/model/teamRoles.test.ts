import { describe, expect, it } from "vitest";
import { MIN_KNOWN, parseRoleCatalog, teamComposition, type RoleCatalog } from "./teamRoles";

const answer = {
  roleBaseline: { front: 5000, damage: 2300, support: 50, cc: 1.8 },
  champions: [
    { id: 54, slug: "malphite", tier: "A", roles: { front: 9000, damage: 2100, support: 0, cc: 3.6, mix: { physical: 10, magic: 85, true: 5 } } },
    { id: 222, slug: "jinx", tier: "B", roles: { front: 2500, damage: 2100, support: 0, cc: 1.4, mix: { physical: 95, magic: 3, true: 2 } } },
    { id: 157, slug: "yasuo", tier: "S+", roles: { front: 6500, damage: 2400, support: 0, cc: 1.6, mix: { physical: 90, magic: 2, true: 8 } } },
    { id: 16, slug: "soraka", tier: "S", roles: { front: 3100, damage: 800, support: 1500, cc: 3.6, mix: null } },
    { id: 86, slug: "garen", tier: "B", roles: { front: 7000, damage: 2600, support: 0, cc: 0.2, mix: { physical: 60, magic: 0, true: 40 } } },
    { id: 4, slug: "twistedfate", tier: "A" },
    { id: "x", roles: { front: 1, damage: 1, support: 1, cc: 1 } },
    { id: 5, roles: { front: -1, damage: 1, support: 1, cc: 1 } },
  ],
};

const catalog = parseRoleCatalog(answer) as RoleCatalog;

describe("parseRoleCatalog", () => {
  it("keeps every well-formed champion's roles by client id, and the average champion", () => {
    expect(catalog.baseline).toEqual({ front: 5000, damage: 2300, support: 50, cc: 1.8 });
    expect([...catalog.byId.keys()]).toEqual([54, 222, 157, 16, 86]);
    expect(catalog.byId.get(16)?.mix).toBeNull();
  });

  it("is null for an older site's answer, or one without any roles", () => {
    expect(parseRoleCatalog({ champions: answer.champions })).toBeNull();
    expect(parseRoleCatalog({ roleBaseline: answer.roleBaseline, champions: [{ id: 4 }] })).toBeNull();
    expect(parseRoleCatalog(null)).toBeNull();
  });
});

describe("teamComposition", () => {
  it("sets each measure against an average team of the same size, and calls out what the team lacks", () => {
    const team = teamComposition([54, 222, 157, 86, 4], catalog)!;
    expect(team.known).toBe(4);
    expect(team.total).toBe(5);
    const byKey = Object.fromEntries(team.lines.map((line) => [line.key, line]));
    // (9000 + 2500 + 6500 + 7000) / (4 × 5000) − 1
    expect(byKey.front).toEqual({ key: "front", vs: 25, lacking: false });
    // 9200 / 9200: as much damage as an average team.
    expect(byKey.damage.vs).toBe(0);
    // Nobody heals or shields.
    expect(byKey.support).toEqual({ key: "support", vs: -100, lacking: true });
    // 6.8 / 7.2 − 1
    expect(byKey.cc.vs).toBe(-6);
  });

  it("splits the team's damage by type, each champion counted by how much damage it deals", () => {
    const { mix } = teamComposition([54, 222, 157, 86], catalog)!;
    // physical: (2100×10 + 2100×95 + 2400×90 + 2600×60) / 9200
    expect(mix).toEqual({ physical: 64, magic: 21, true: 15 });
    expect(mix!.physical + mix!.magic + mix!.true).toBe(100);
  });

  it("leaves the split out when a counted champion has none", () => {
    expect(teamComposition([54, 222, 16], catalog)?.mix).toBeNull();
  });

  it("is null with too few champions with numbers, or no numbers at all", () => {
    expect(MIN_KNOWN).toBe(3);
    expect(teamComposition([54, 222, 4, 999], catalog)).toBeNull();
    expect(teamComposition([54, 222, 157], null)).toBeNull();
  });
});
