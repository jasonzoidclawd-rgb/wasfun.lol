import { describe, expect, it } from "vitest";
import {
  aggregateSlotEvidence,
  analyzeMatchSlots,
  buildAugmentLookup,
  findHeadlinerFieldCandidates,
  isHeadlinerPatch,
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
    { augmentId: "ARAM_TransmuteChaos", name: "Transmute: Chaos", rarity: "prismatic", cdragon: { rosterId: 1243 } },
    { augmentId: "ARAM_PandorasBox", name: "Pandora's Box", rarity: "prismatic", cdragon: { rosterId: 12317 } },
    { augmentId: "NoRoster", name: "No roster id", rarity: "gold", cdragon: {} },
    // Pentakill ability upgrades land in the registry as gold "augments" (26.21 PBE)
    { augmentId: "GoH_PentakillAug_Q", name: "HEAVY", rarity: "gold", cdragon: { rosterId: 3170 } },
    { augmentId: "GoH_PentakillAug_Generic", name: "", rarity: "gold", cdragon: { rosterId: 3176 } },
  ],
});
const HEADLINER_VERSION = { gameVersion: "16.21.8282428.1234" };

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

  it("leaves Transmute and Pandora's Box holders out of the order tests but not the fill-shape test", () => {
    const rows: Row[] = [
      // Transmute: Chaos at round 2 granted two extras: five augments at level 11, silver first two, scrambled rarities
      { slots: [11, 1243, 12, 31, 21, 0], level: 11 },
      // Pandora's Box re-rolled everything prismatic
      { slots: [31, 31, 12317, 0, 0, 0], level: 12 },
      { slots: [11, 21, 31, 0, 0, 0], level: 12 },
      { slots: [12, 22, 31, 0, 0, 0], level: 12 },
    ];
    const match = mayhemMatch("TW2_6", rows);
    for (const p of match.info.participants as Array<Record<string, unknown>>) {
      p.playerAugment5 = (rows[(p.participantId as number) - 1].slots[4] ?? 0) as number;
      p.playerAugment6 = 0;
    }
    const a = analyzeMatchSlots(match, lookup);
    expect(a.participants[0]).toMatchObject({ filled: 5, pattern: "prefix", extraGranters: ["ARAM_TransmuteChaos"], overLevel: false });
    expect(a.participants[1].extraGranters).toEqual(["ARAM_PandorasBox"]);
    expect(a.excludedParticipants).toBe(2);
    expect(a.silverSilverViolations).toBe(0);
    expect(a.overLevelParticipants).toBe(0);
    // agreement counts only the two clean rows
    expect(a.slotRarityAgreement.slice(0, 3).map((s) => [s.filled, s.modal, s.agreement])).toEqual([
      [2, "silver", 1],
      [2, "gold", 1],
      [2, "prismatic", 1],
    ]);
  });

  it("drops Pentakill upgrade rows from the picks and keeps the positions of the cards around them", () => {
    const rows: Row[] = [
      // HEAVY taken on the Pentakill screen after pick 1; it sits in playerAugment2 and is not a card
      { slots: [11, 3170, 21, 31, 0], level: 16 },
      // blank Pentakill row (3176) known only by its augmentId pattern, after all four picks
      { slots: [11, 21, 31, 22, 3176], level: 16 },
      // unknown-to-catalog Pentakill id still dropped by roster id
      { slots: [12, 22, 31, 3172, 0], level: 12 },
      { slots: [12, 22, 31, 0, 0], level: 12 },
    ];
    const match = mayhemMatch("TW2_7", rows, HEADLINER_VERSION);
    for (const p of match.info.participants as Array<Record<string, unknown>>) {
      p.playerAugment5 = rows[(p.participantId as number) - 1].slots[4] ?? 0;
    }
    const a = analyzeMatchSlots(match, lookup);
    expect(a.headlinerPatch).toBe(true);
    expect(a.participants[0]).toMatchObject({
      filled: 3,
      picks: [11, 21, 31],
      cardSlots: [11, 21, 31, 0],
      pentakillUpgrades: [3170],
      pattern: "prefix",
      extraPick: "none",
      overLevel: false,
      unmapped: [],
    });
    expect(a.participants[1]).toMatchObject({ filled: 4, pentakillUpgrades: [3176], overLevel: false });
    expect(a.participants[2]).toMatchObject({ filled: 3, pentakillUpgrades: [3172], unmapped: [], overLevel: false });
    expect(a.pentakillParticipants).toBe(3);
    expect(a.excludedParticipants).toBe(0);
    // slot 2 is gold for every row once the upgrade row is removed
    expect(a.slotRarityAgreement[1]).toMatchObject({ slot: 2, filled: 4, modal: "gold", agreement: 1 });
    expect(a.slotRarityAgreement[4]).toMatchObject({ slot: 5, filled: 0 });
  });

  it("reads one pick beyond the level as the K/DA extra pick on a Headliner patch, and as over-level before it", () => {
    const rows: Row[] = [
      // photocards completed at level 6, after pick 1, while dead: two silvers at one opened round
      { slots: [11, 12, 0, 0, 0], level: 6 },
      { slots: [11, 21, 0, 0, 0], level: 9 },
      { slots: [12, 21, 0, 0, 0], level: 9 },
      // full game with the K/DA pick: five cards at level 16
      { slots: [11, 21, 31, 22, 12], level: 16 },
      // two beyond the level is still a failure
      { slots: [11, 21, 31, 22, 12], level: 10 },
    ];
    const withSlot5 = (match: ReturnType<typeof mayhemMatch>) => {
      for (const p of match.info.participants as Array<Record<string, unknown>>) {
        p.playerAugment5 = rows[(p.participantId as number) - 1].slots[4] ?? 0;
      }
      return match;
    };
    const live = analyzeMatchSlots(withSlot5(mayhemMatch("TW2_8", rows, HEADLINER_VERSION)), lookup);
    expect(live.participants.map((p) => p.extraPick)).toEqual(["kda-candidate", "none", "none", "kda-candidate", "none"]);
    expect(live.participants.map((p) => p.overLevel)).toEqual([false, false, false, false, true]);
    expect(live.kdaCandidates).toBe(2);
    expect(live.overLevelParticipants).toBe(1);
    // K/DA rows leave the order tests: the silver-silver pair at row 0 is not a violation, slot 2 agreement uses the others
    expect(live.excludedParticipants).toBe(2);
    expect(live.silverSilverViolations).toBe(0);
    expect(live.slotRarityAgreement[1]).toMatchObject({ slot: 2, filled: 3, modal: "gold", agreement: 1 });

    const before = analyzeMatchSlots(withSlot5(mayhemMatch("TW2_9", rows, { gameVersion: "16.20.8248524.1" })), lookup);
    expect(before.headlinerPatch).toBe(false);
    expect(before.kdaCandidates).toBe(0);
    expect(before.participants.map((p) => p.extraPick)).toEqual(["none", "none", "none", "none", "none"]);
    expect(before.overLevelParticipants).toBe(3);
    expect(before.silverSilverViolations).toBe(1);
  });

  it("reads up to two picks beyond the level as K/DA extra picks on a Headliner patch, never more than six", () => {
    const rows: Row[] = [
      // a player saw six screens: four regular picks and two photocard rewards
      { slots: [11, 21, 31, 22, 12, 21], level: 18 },
      { slots: [11, 21, 31, 0, 0, 0], level: 9 },
      // three beyond the level is a failure
      { slots: [11, 21, 31, 22, 12, 0], level: 9 },
    ];
    const match = mayhemMatch("TW2_12", rows, HEADLINER_VERSION);
    for (const p of match.info.participants as Array<Record<string, unknown>>) {
      const row = rows[(p.participantId as number) - 1];
      p.playerAugment5 = row.slots[4] ?? 0;
      p.playerAugment6 = row.slots[5] ?? 0;
    }
    const a = analyzeMatchSlots(match, lookup);
    expect(a.participants.map((p) => p.filled)).toEqual([6, 3, 5]);
    expect(a.participants.map((p) => p.extraPick)).toEqual(["kda-candidate", "kda-candidate", "none"]);
    expect(a.participants.map((p) => p.overLevel)).toEqual([false, false, true]);
    expect(a.overLevelParticipants).toBe(1);
  });

  it("knows which gameVersion numbering carries Headliners", () => {
    expect(isHeadlinerPatch("16.20.8248524.1")).toBe(false);
    expect(isHeadlinerPatch("16.21.8282428.1")).toBe(true);
    expect(isHeadlinerPatch("17.1.1.1")).toBe(true);
    expect(isHeadlinerPatch("26.20.1")).toBe(false);
    expect(isHeadlinerPatch("26.21")).toBe(true);
    expect(isHeadlinerPatch("27.1")).toBe(true);
    expect(isHeadlinerPatch(null)).toBeNull();
    expect(isHeadlinerPatch("pbe")).toBeNull();
  });

  it("lists payload keys that could name the headlining band, without reading their values", () => {
    const match = mayhemMatch("TW2_10", orderedRows, { headlinerBandId: 3, teams: [{ teamId: 100, bans: [] }] });
    for (const p of match.info.participants as Array<Record<string, unknown>>) {
      p.challenges = { kda: 4.5, photocardsCollected: 4 };
      p.missions = { playerScore0: 1 };
    }
    expect(findHeadlinerFieldCandidates(match)).toEqual(["info.headlinerBandId", "info.participants[].challenges.photocardsCollected"]);
    expect(analyzeMatchSlots(mayhemMatch("TW2_11", orderedRows), lookup).headlinerFieldCandidates).toEqual([]);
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
    expect(evidence.cleanParticipants).toBe(120);
    expect(evidence.excludedParticipants).toBe(0);
    expect(evidence.prefixShare).toBe(1);
    expect(evidence.perSlot.map((s) => s.meanAgreement)).toEqual([1, 1, 1, 1]);
    expect(evidence.queueIds).toEqual({ "450": 12 });
  });

  it("stays supported when about a tenth of the rows hold a Transmute, and says how many were excluded", () => {
    // one player per match took Transmute: Chaos at round 2 and holds five augments at level 11
    const rows: Row[] = [{ slots: [11, 1243, 12, 31], level: 11 }, ...orderedRows.slice(1)];
    const analyses = Array.from({ length: 12 }, (_, i) => analyzeMatchSlots(mayhemMatch(`TW2_${i}`, rows), lookup));
    const evidence = aggregateSlotEvidence(analyses);
    expect(evidence.verdict).toBe("supported");
    expect(evidence.excludedParticipants).toBe(12);
    expect(evidence.cleanParticipants).toBe(108);
    expect(evidence.overLevelParticipants).toBe(0);
    expect(evidence.silverSilverViolations).toBe(0);
    expect(evidence.reasons[0]).toContain("12 excluded");
  });

  it("stays supported on a Headliner patch with K/DA extra picks and Pentakill upgrade rows in the mix", () => {
    // row 0: K/DA 5th pick at level 16; row 1: Pentakill HEAVY in slot 2; the rest ordered
    const rows: Row[] = [{ slots: [11, 21, 31, 22, 12], level: 16 }, { slots: [11, 3170, 21, 31, 22], level: 16 }, ...orderedRows.slice(2)];
    const analyses = Array.from({ length: 12 }, (_, i) => {
      const match = mayhemMatch(`TW2_${i}`, rows, HEADLINER_VERSION);
      for (const p of match.info.participants as Array<Record<string, unknown>>) {
        p.playerAugment5 = rows[(p.participantId as number) - 1].slots[4] ?? 0;
      }
      return analyzeMatchSlots(match, lookup);
    });
    const evidence = aggregateSlotEvidence(analyses);
    expect(evidence.verdict).toBe("supported");
    expect(evidence.headlinerMatches).toBe(12);
    expect(evidence.kdaCandidates).toBe(12);
    expect(evidence.pentakillParticipants).toBe(12);
    expect(evidence.excludedParticipants).toBe(12);
    expect(evidence.cleanParticipants).toBe(108);
    expect(evidence.overLevelParticipants).toBe(0);
    expect(evidence.unmappedIds).toEqual([]);
    expect(evidence.perSlot[4]).toMatchObject({ slot: 5, filled: 0 });
    expect(evidence.reasons[1]).toContain("12 rows read as K/DA extra picks, 12 rows carried Pentakill upgrade ids");
  });

  it("is inconclusive when too few rows are free of extra-granting augments", () => {
    const rows: Row[] = orderedRows.map((r, i) => (i < 8 ? { slots: [11, 1243, 12, 31], level: 16 } : r));
    const analyses = Array.from({ length: 12 }, (_, i) => analyzeMatchSlots(mayhemMatch(`TW2_${i}`, rows), lookup));
    const evidence = aggregateSlotEvidence(analyses);
    expect(evidence.verdict).toBe("inconclusive");
    expect(evidence.cleanParticipants).toBe(24);
    expect(evidence.reasons[0]).toContain("40 needed");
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
