import { describe, expect, it } from "vitest";
import {
  aggregateSlotEvidence,
  analyzeMatchSlots,
  buildAugmentLookup,
  roundsOpenedAtLevel,
  summarizeTimelineAugmentEvents,
  type AugmentLookup,
} from "@/lib/riot/augment-slots";
import { regionalRouteForPlatform } from "@/lib/riot/routing";

const lookup: AugmentLookup = buildAugmentLookup({
  augments: [
    { augmentId: "ARAM_Silver1", name: "Silver One", rarity: "silver", cdragon: { rosterId: 11 } },
    { augmentId: "ARAM_Silver2", name: "Silver Two", rarity: "silver", cdragon: { rosterId: 12 } },
    { augmentId: "ARAM_Gold1", name: "Gold One", rarity: "gold", cdragon: { rosterId: 21 } },
    { augmentId: "ARAM_Gold2", name: "Gold Two", rarity: "gold", cdragon: { rosterId: 22 } },
    { augmentId: "ARAM_Prism1", name: "Prism One", rarity: "prismatic", cdragon: { rosterId: 31 } },
    { augmentId: "NoRoster", name: "No roster id", rarity: "gold", cdragon: {} },
  ],
});

type Row = { slots: number[]; level: number; win?: boolean };

/** a 10-player Howling Abyss match whose slots follow the mode's own rules */
function mayhemMatch(id: string, rows: Row[], extra: Record<string, unknown> = {}) {
  return {
    metadata: { matchId: id, participants: rows.map((_, i) => `puuid-${i}`) },
    info: {
      gameMode: "ARAM",
      mapId: 12,
      queueId: 450,
      gameVersion: "26.20.1",
      gameDuration: 1234,
      participants: rows.map((row, i) => ({
        puuid: `puuid-${i}`,
        riotIdGameName: "Do Not Persist",
        participantId: i + 1,
        championName: `Champ${i}`,
        teamId: i < 5 ? 100 : 200,
        win: row.win ?? i < 5,
        champLevel: row.level,
        playerAugment1: row.slots[0] ?? 0,
        playerAugment2: row.slots[1] ?? 0,
        playerAugment3: row.slots[2] ?? 0,
        playerAugment4: row.slots[3] ?? 0,
      })),
      ...extra,
    },
  };
}

// round 1 silver, round 2 gold, round 3 prismatic, round 4 gold; two players died late and hold 3
const orderedRows: Row[] = Array.from({ length: 10 }, (_, i) =>
  i < 8 ? { slots: [11, 21, 31, 22], level: 16 } : { slots: [12, 22, 31, 0], level: 14 },
);

describe("analyzeMatchSlots", () => {
  it("reads slots, fill shape, rarities and level consistency without identity fields", () => {
    const a = analyzeMatchSlots(mayhemMatch("TW2_1", orderedRows), lookup);
    expect(a.kind).toBe("mayhem-like");
    expect(a.slotKeys).toEqual(["playerAugment1", "playerAugment2", "playerAugment3", "playerAugment4"]);
    expect(a.participants[0]).toMatchObject({
      filled: 4,
      pattern: "prefix",
      rarities: ["silver", "gold", "prismatic", "gold"],
      augmentIds: ["ARAM_Silver1", "ARAM_Gold1", "ARAM_Prism1", "ARAM_Gold2"],
      overLevel: false,
    });
    expect(a.participants[9]).toMatchObject({ filled: 3, pattern: "prefix", overLevel: false });
    expect(a.slotRarityAgreement.map((s) => [s.slot, s.filled, s.modal, s.agreement])).toEqual([
      [1, 10, "silver", 1],
      [2, 10, "gold", 1],
      [3, 10, "prismatic", 1],
      [4, 8, "gold", 1],
    ]);
    expect(a.silverSilverViolations).toBe(0);
    expect(JSON.stringify(a)).not.toContain("puuid");
    expect(JSON.stringify(a)).not.toContain("Do Not Persist");
  });

  it("flags holes, unknown ids, silver-silver pairs and more picks than the level allows", () => {
    const rows: Row[] = [
      { slots: [11, 0, 31, 0], level: 16 }, // hole
      { slots: [11, 12, 0, 0], level: 9 }, // silver then silver
      { slots: [11, 21, 31, 22], level: 10 }, // 4 picks at level 10: only 2 rounds opened
      { slots: [9999, 21, 0, 0], level: 9 }, // unknown id
    ];
    const a = analyzeMatchSlots(mayhemMatch("TW2_2", rows), lookup);
    expect(a.participants.map((p) => p.pattern)).toEqual(["holes", "prefix", "prefix", "prefix"]);
    expect(a.participants[3].unmapped).toEqual([9999]);
    expect(a.silverSilverViolations).toBe(1);
    expect(a.overLevelParticipants).toBe(1);
    // the hole's third slot still counts positionally for slot-3 rarity
    expect(a.slotRarityAgreement[2]).toMatchObject({ slot: 3, filled: 2, modal: "prismatic", agreement: 1 });
  });

  it("classifies Arena and augment-less matches apart from Mayhem", () => {
    expect(analyzeMatchSlots(mayhemMatch("NA1_3", orderedRows, { gameMode: "CHERRY", mapId: 30 }), lookup).kind).toBe("arena");
    const none = orderedRows.map((r) => ({ ...r, slots: [0, 0, 0, 0] }));
    expect(analyzeMatchSlots(mayhemMatch("TW2_4", none), lookup).kind).toBe("no-augments");
    expect(analyzeMatchSlots(mayhemMatch("TW2_5", orderedRows, { gameMode: "CLASSIC", mapId: 11 }), lookup).kind).toBe("augments-other-map");
  });

  it("rounds open at levels 3, 7, 11 and 15", () => {
    expect([2, 3, 7, 10, 11, 15, 18].map(roundsOpenedAtLevel)).toEqual([0, 1, 2, 2, 3, 4, 4]);
    expect(roundsOpenedAtLevel(null)).toBe(4);
  });
});

describe("aggregateSlotEvidence", () => {
  it("supports slot = round when every rule holds across enough matches", () => {
    const analyses = Array.from({ length: 12 }, (_, i) => analyzeMatchSlots(mayhemMatch(`TW2_${i}`, orderedRows), lookup));
    const evidence = aggregateSlotEvidence(analyses);
    expect(evidence.verdict).toBe("supported");
    expect(evidence.matches).toBe(12);
    expect(evidence.filledParticipants).toBe(120);
    expect(evidence.prefixShare).toBe(1);
    expect(evidence.perSlot.map((s) => s.meanAgreement)).toEqual([1, 1, 1, 1]);
    expect(evidence.queueIds).toEqual({ "450": 12 });
  });

  it("is inconclusive below the match floor and ignores Arena matches", () => {
    const analyses = [
      ...Array.from({ length: 4 }, (_, i) => analyzeMatchSlots(mayhemMatch(`TW2_${i}`, orderedRows), lookup)),
      analyzeMatchSlots(mayhemMatch("NA1_x", orderedRows, { gameMode: "CHERRY", mapId: 30 }), lookup),
    ];
    const evidence = aggregateSlotEvidence(analyses);
    expect(evidence.verdict).toBe("inconclusive");
    expect(evidence.matches).toBe(4);
    expect(evidence.reasons[0]).toContain("10 needed");
  });

  it("contradicts slot = round when slot rarities are scrambled across players", () => {
    // each player's slots hold the same four rarities in a different order: no tier sync per slot
    const scrambled: Row[] = Array.from({ length: 10 }, (_, i) => {
      const base = [11, 21, 31, 22];
      const rotated = [...base.slice(i % 4), ...base.slice(0, i % 4)];
      return { slots: rotated, level: 16 };
    });
    const analyses = Array.from({ length: 12 }, (_, i) => analyzeMatchSlots(mayhemMatch(`TW2_${i}`, scrambled), lookup));
    const evidence = aggregateSlotEvidence(analyses);
    expect(evidence.verdict).toBe("contradicted");
    expect(evidence.reasons.join(" ")).toContain("rarity sync");
  });
});

describe("summarizeTimelineAugmentEvents", () => {
  it("counts event types and keeps only augment-mentioning events, sanitized", () => {
    const timeline = {
      info: {
        frames: [
          { events: [{ type: "ITEM_PURCHASED", timestamp: 1000, participantId: 1, itemId: 1001 }] },
          {
            events: [
              { type: "CHAMPION_KILL", timestamp: 90000, killerId: 2 },
              { type: "AUGMENT_SELECTED", timestamp: 91000, participantId: 2, augmentId: 21, puuid: "secret" },
            ],
          },
        ],
      },
    };
    const evidence = summarizeTimelineAugmentEvents(timeline);
    expect(evidence.frames).toBe(2);
    expect(evidence.eventTypes).toEqual({ ITEM_PURCHASED: 1, CHAMPION_KILL: 1, AUGMENT_SELECTED: 1 });
    expect(evidence.augmentEvents).toEqual([
      { type: "AUGMENT_SELECTED", timestamp: 91000, participantId: 2, keys: ["augmentId", "participantId", "puuid", "timestamp", "type"] },
    ]);
    expect(JSON.stringify(evidence)).not.toContain("secret");
  });
});

describe("regionalRouteForPlatform", () => {
  it("routes TW to the SEA regional host", () => {
    expect(regionalRouteForPlatform("tw2")).toBe("sea");
    expect(regionalRouteForPlatform("kr")).toBe("asia");
    expect(regionalRouteForPlatform("na1")).toBe("americas");
    expect(regionalRouteForPlatform("euw1")).toBe("europe");
  });
});
