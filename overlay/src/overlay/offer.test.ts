import { describe, expect, it } from "vitest";
import {
  CLEAR_FRAMES,
  CLOSED_PICK,
  CONFIRM_FRAMES,
  EMPTY_TRACKER,
  ERROR_INTERVAL_MS,
  OTHER_SCREEN_FRAMES,
  type OfferTracker,
  OFFER_INTERVAL_MS,
  SETTLE_INTERVAL_MS,
  SETTLE_WINDOW_MS,
  WATCH_INTERVAL_MS,
  cleanRead,
  nameLengthsBySlug,
  nextShownSlots,
  offerConfirmed,
  offerSlots,
  partialOfferSlots,
  unmatchedRegions,
  PICK_GONE_FRAMES,
  scanDelay,
  ownWorkMs,
  trackOffer,
  trackOtherScreen,
  trackPickScreen,
} from "./offer";

const card = (slug: string, regionIndex: number) => ({ augment: { slug }, regionIndex });
const full = [card("a", 0), card("b", 1), card("c", 2)];

describe("trackPickScreen", () => {
  it("opens as soon as the button is up", () => {
    expect(trackPickScreen(CLOSED_PICK, true, false).open).toBe(true);
    expect(trackPickScreen(CLOSED_PICK, false, false)).toBe(CLOSED_PICK);
  });

  it("closes once the button and the cards have been gone long enough", () => {
    let pick = trackPickScreen(CLOSED_PICK, true, true);
    for (let pass = 1; pass < PICK_GONE_FRAMES; pass++) {
      pick = trackPickScreen(pick, false, false);
      expect(pick.open).toBe(true);
    }
    expect(trackPickScreen(pick, false, false)).toEqual(CLOSED_PICK);
  });

  it("stays open while a tooltip covers the button but the cards are still read", () => {
    let pick = trackPickScreen(CLOSED_PICK, true, true);
    for (let pass = 0; pass < PICK_GONE_FRAMES * 3; pass++) {
      pick = trackPickScreen(pick, false, true);
    }
    expect(pick).toEqual({ open: true, gone: 0 });
  });

  it("opens again for the next pick", () => {
    let pick = trackPickScreen(CLOSED_PICK, true, true);
    for (let pass = 0; pass < PICK_GONE_FRAMES; pass++) pick = trackPickScreen(pick, false, false);
    expect(pick.open).toBe(false);
    expect(trackPickScreen(pick, true, false).open).toBe(true);
  });
});

describe("trackOtherScreen", () => {
  // A stat anvil's shards under the button the augment screen left up.
  const anvil = [
    { text: "攻擊力", region_index: 0 },
    { text: "技能急速", region_index: 1 },
    { text: "生命值", region_index: 2 },
  ];

  it("ends a shown offer once three names that are no augment have been read long enough", () => {
    let looks = 0;
    for (let pass = 1; pass < OTHER_SCREEN_FRAMES; pass++) {
      looks = trackOtherScreen(looks, true, 0, unmatchedRegions(anvil, []).length);
      expect(looks).toBeLessThan(OTHER_SCREEN_FRAMES);
    }
    looks = trackOtherScreen(looks, true, 0, unmatchedRegions(anvil, []).length);
    expect(looks).toBe(OTHER_SCREEN_FRAMES);
  });

  it("leaves the offer alone when a card still matches, a name is unread, or nothing is shown", () => {
    expect(trackOtherScreen(2, true, 1, 2)).toBe(0);
    expect(trackOtherScreen(2, true, 0, 2)).toBe(0);
    expect(trackOtherScreen(2, false, 0, 3)).toBe(0);
    // A tooltip over one card: the other two still match.
    const tooltip = [{ text: "造成額外傷害", region_index: 1 }];
    expect(trackOtherScreen(2, true, 2, unmatchedRegions(tooltip, [card("a", 0), card("c", 2)]).length)).toBe(0);
  });
});

describe("offerSlots", () => {
  it("lists the augments by card slot, whatever order they were read in", () => {
    expect(offerSlots(full)).toEqual(["a", "b", "c"]);
    expect(offerSlots([card("c", 2), card("a", 0), card("b", 1)])).toEqual(["a", "b", "c"]);
  });

  it("is null unless three distinct cards fill slots 0 to 2", () => {
    expect(offerSlots([])).toBeNull();
    expect(offerSlots(full.slice(0, 2))).toBeNull();
    expect(offerSlots([card("a", 0), card("a", 1), card("c", 2)])).toBeNull();
    expect(offerSlots([card("a", 0), card("b", 0), card("c", 2)])).toBeNull();
    expect(offerSlots([card("a", 0), card("b", 1), card("c", 3)])).toBeNull();
  });
});

describe("partialOfferSlots", () => {
  it("names two known cards and one card read but not in the catalog", () => {
    expect(partialOfferSlots([card("a", 0), card("c", 2)], [1])).toEqual(["a", null, "c"]);
  });

  it("is null without exactly two distinct known cards and one unknown slot", () => {
    expect(partialOfferSlots(full, [])).toBeNull();
    expect(partialOfferSlots([card("a", 0), card("c", 2)], [])).toBeNull();
    expect(partialOfferSlots([card("a", 0)], [1, 2])).toBeNull();
    expect(partialOfferSlots([card("a", 0), card("a", 2)], [1])).toBeNull();
    expect(partialOfferSlots([card("a", 0), card("c", 2)], [2])).toBeNull();
  });
});

describe("unmatchedRegions", () => {
  it("lists card slots whose read name matched no augment", () => {
    const read = [
      { text: "手腳麻利", region_index: 0 },
      { text: "大鬧一場", region_index: 1 },
      { text: " ", region_index: 2 },
    ];
    expect(unmatchedRegions(read, [card("deft", 0)])).toEqual([1]);
    expect(unmatchedRegions([{ text: "x", region_index: 1 }], [])).toEqual([]);
    expect(unmatchedRegions([{ text: "大鬧一場", region_index: 3 }], [])).toEqual([]);
  });
});

describe("trackOffer", () => {
  const seen = (tracker: OfferTracker, ...frames: Array<ReturnType<typeof card>[]>) =>
    frames.reduce((current, frame) => trackOffer(current, frame), tracker);

  it("shows three known cards on the first read, so badges are not a pass late", () => {
    const tracker = trackOffer(EMPTY_TRACKER, full);
    expect(tracker.hits).toBe(CONFIRM_FRAMES);
    expect(offerConfirmed(tracker)).toBe(true);
  });

  it("moves to a rerolled offer at once", () => {
    const tracker = seen(EMPTY_TRACKER, full, full, [card("a", 0), card("e", 1), card("c", 2)]);
    expect(tracker).toMatchObject({ key: "a|e|c", hits: 1, misses: 0 });
    expect(offerConfirmed(tracker)).toBe(true);
  });

  it("keeps a confirmed offer through short OCR dropouts", () => {
    let tracker = seen(EMPTY_TRACKER, full, full);
    for (let miss = 1; miss < CLEAR_FRAMES; miss++) {
      tracker = trackOffer(tracker, []);
      expect(offerConfirmed(tracker)).toBe(true);
    }
    tracker = trackOffer(tracker, full);
    expect(tracker.misses).toBe(0);
  });

  it("keeps the offer when one card is unreadable but the other two agree", () => {
    let tracker = seen(EMPTY_TRACKER, full, full);
    for (let frame = 0; frame < CLEAR_FRAMES * 3; frame++) {
      tracker = trackOffer(tracker, [card("a", 0), card("c", 2)]);
      expect(offerConfirmed(tracker)).toBe(true);
    }
  });

  it("does not keep the offer alive on cards that disagree with it", () => {
    let tracker = seen(EMPTY_TRACKER, full, full);
    for (let frame = 0; frame < CLEAR_FRAMES; frame++) {
      tracker = trackOffer(tracker, [card("a", 0), card("x", 2)]);
    }
    expect(tracker).toEqual(EMPTY_TRACKER);
  });

  it("does not confirm an offer from partial reads alone", () => {
    const tracker = seen(EMPTY_TRACKER, [card("a", 0), card("b", 1)], [card("a", 0), card("b", 1)]);
    expect(offerConfirmed(tracker)).toBe(false);
  });

  it("confirms two known cards and one unknown card after two frames", () => {
    const frame = [card("a", 0), card("c", 2)];
    let tracker = trackOffer(EMPTY_TRACKER, frame, [1]);
    expect(offerConfirmed(tracker)).toBe(false);
    tracker = trackOffer(tracker, frame, [1]);
    expect(offerConfirmed(tracker)).toBe(true);
    expect(tracker.slots).toEqual(["a", null, "c"]);
  });

  it("keeps a confirmed full offer when a hovered card reads as unknown", () => {
    let tracker = seen(EMPTY_TRACKER, full, full);
    tracker = trackOffer(tracker, [card("a", 0), card("c", 2)], [1]);
    expect(tracker).toMatchObject({ key: "a|b|c", misses: 0 });
  });

  it("moves to the full offer once the unknown card is recognised", () => {
    const frame = [card("a", 0), card("c", 2)];
    let tracker = trackOffer(trackOffer(EMPTY_TRACKER, frame, [1]), frame, [1]);
    tracker = trackOffer(tracker, full);
    expect(tracker).toMatchObject({ key: "a|b|c", hits: 1 });
  });

  it("clears after enough frames without the offer", () => {
    let tracker = seen(EMPTY_TRACKER, full, full);
    for (let miss = 0; miss < CLEAR_FRAMES; miss++) tracker = trackOffer(tracker, []);
    expect(tracker).toEqual(EMPTY_TRACKER);
    expect(offerConfirmed(tracker)).toBe(false);
  });

  it("never confirms partial reads that keep changing", () => {
    let tracker = EMPTY_TRACKER;
    const noise: Array<[ReturnType<typeof card>[], number[]]> = [
      [[card("a", 0), card("b", 1)], [2]],
      [[], []],
      [[card("d", 0), card("f", 2)], [1]],
      [[card("x", 1), card("y", 2)], [0]],
    ];
    for (const [frame, unknown] of noise) {
      tracker = trackOffer(tracker, frame, unknown);
      expect(offerConfirmed(tracker)).toBe(false);
    }
  });
});

describe("cleanRead", () => {
  const lookup = new Map([
    ["暗夜潛行", { slug: "nightstalking" }],
    ["nightstalking", { slug: "nightstalking" }],
    ["老練狙擊手", { slug: "skilled-sniper" }],
  ]);
  const lengths = nameLengthsBySlug(lookup);

  it("takes the whole name, give or take one character", () => {
    expect(cleanRead("暗夜潛行", "nightstalking", lengths)).toBe(true);
    expect(cleanRead("夜潛行", "nightstalking", lengths)).toBe(true);
    expect(cleanRead("nightstalking", "nightstalking", lengths)).toBe(true);
  });

  it("rejects a read a tooltip lengthened or cut short", () => {
    expect(cleanRead("沉重王沉重王冠老練狙擊手", "skilled-sniper", lengths)).toBe(false);
    expect(cleanRead("狙擊", "skilled-sniper", lengths)).toBe(false);
    expect(cleanRead("暗夜潛行", "unknown", lengths)).toBe(false);
  });
});

describe("nextShownSlots", () => {
  const offer = ["a", "b", "c"];

  it("shows the first confirmed offer", () => {
    expect(nextShownSlots(true, null, offer, [])).toBe(offer);
    expect(nextShownSlots(true, null, null, [])).toBeNull();
  });

  it("keeps the offer while a tooltip hides or garbles the names", () => {
    expect(nextShownSlots(true, offer, null, [])).toBe(offer);
    expect(nextShownSlots(true, offer, ["a", null, "c"], [0, 2])).toBe(offer);
    // A tooltip fragment matched another augment in the middle slot.
    expect(nextShownSlots(true, offer, ["a", "x", "c"], [0, 2])).toBe(offer);
  });

  it("moves to a reroll read cleanly", () => {
    const rerolled = ["a", "e", "c"];
    expect(nextShownSlots(true, offer, rerolled, [0, 1, 2])).toBe(rerolled);
    expect(nextShownSlots(true, offer, rerolled, [1])).toBe(rerolled);
  });

  it("fills in a new card once it is in the catalog and read cleanly", () => {
    const partial = ["a", null, "c"];
    expect(nextShownSlots(true, partial, offer, [1])).toBe(offer);
    expect(nextShownSlots(true, partial, offer, [0, 2])).toBe(partial);
  });

  it("takes everything down when the pick closes", () => {
    expect(nextShownSlots(false, offer, offer, [0, 1, 2])).toBeNull();
  });

  it("keeps badges up through a tooltip that outlasts the tracker", () => {
    let tracker = EMPTY_TRACKER;
    let shown: ReadonlyArray<string | null> | null = null;
    const frames: Array<[ReturnType<typeof card>[], number[]]> = [
      [full, [0, 1, 2]],
      // The cursor rests on the first card: its tooltip covers the names.
      ...Array.from({ length: CLEAR_FRAMES * 4 }, (): [ReturnType<typeof card>[], number[]] => [
        [card("c", 2)],
        [2],
      ]),
    ];
    for (const [frame, clean] of frames) {
      tracker = trackOffer(tracker, frame, frame.length === 1 ? [0] : []);
      const slots = offerSlots(frame);
      const confirmed = slots && offerConfirmed(tracker) ? slots : null;
      shown = nextShownSlots(true, shown, confirmed, clean);
      expect(shown).toEqual(["a", "b", "c"]);
    }
  });
});

describe("scanDelay", () => {
  const open = trackPickScreen(CLOSED_PICK, true, false);

  it("reads back to back until the offer shows, then watches for rerolls", () => {
    expect(scanDelay(CLOSED_PICK, false, 0)).toBe(WATCH_INTERVAL_MS);
    expect(scanDelay(open, false, 200)).toBe(SETTLE_INTERVAL_MS);
    expect(scanDelay(open, true, 200)).toBe(OFFER_INTERVAL_MS);
    expect(ERROR_INTERVAL_MS).toBeGreaterThan(WATCH_INTERVAL_MS);
  });

  it("slows down on a pick with no augment names, like an ability upgrade", () => {
    expect(scanDelay(open, false, SETTLE_WINDOW_MS + 1)).toBe(OFFER_INTERVAL_MS);
  });

  it("leaves room in 0.2 s for a look and a read", () => {
    // The button can come up just after a look; the next look finds it and the
    // read must still land the badges inside 200 ms.
    expect(WATCH_INTERVAL_MS + SETTLE_INTERVAL_MS).toBeLessThanOrEqual(50);
    expect(OFFER_INTERVAL_MS).toBeLessThanOrEqual(50);
  });

  it("looks for the button at least every two frames of a 60 Hz game", () => {
    expect(WATCH_INTERVAL_MS).toBeLessThanOrEqual(34);
  });

  it("looks again at once when the button and cards are gone", () => {
    const fading = trackPickScreen(open, false, false);
    expect(fading.open).toBe(true);
    expect(scanDelay(fading, true, 5000)).toBe(SETTLE_INTERVAL_MS);
    expect(trackPickScreen(fading, false, false).open).toBe(false);
  });
});

describe("ownWorkMs", () => {
  const stages = {
    window_ms: 0,
    monitors_ms: 0,
    button_ms: 0,
    names_ms: 0,
    upscale_ms: 0,
    read_ms: 0,
    cards_remembered: 0,
    total_ms: 0,
  };
  const latency = {
    badgesMs: 640,
    captureMs: 0,
    ocrMs: 0,
    engineMs: 0,
    looks: 4,
    firstTextMs: 560,
    lookMs: 70,
    stages,
    ipcMs: 0,
    matchMs: 0,
    decidedAt: 1,
  };

  it("counts from the first card text read, not from the button", () => {
    expect(ownWorkMs(latency, null)).toBe(80);
  });

  it("adds the time to draw once it is known", () => {
    expect(ownWorkMs(latency, 12)).toBe(92);
  });
});

describe("a four-card offer", () => {
  const four = [card("a", 0), card("b", 1), card("c", 2), card("d", 3)];

  it("is an offer only with all four cards in four slots", () => {
    expect(offerSlots(four, 4)).toEqual(["a", "b", "c", "d"]);
    expect(offerSlots(four)).toBeNull();
    expect(offerSlots(four.slice(0, 3), 4)).toBeNull();
    expect(offerSlots([card("a", 0), card("b", 1), card("c", 2), card("c", 3)], 4)).toBeNull();
    expect(offerSlots([card("a", 0), card("b", 1), card("c", 2), card("d", 4)], 4)).toBeNull();
  });

  it("takes three known cards and one unreadable name for an offer with a new augment", () => {
    expect(partialOfferSlots(four.slice(0, 3), [3], 4)).toEqual(["a", "b", "c", null]);
    expect(partialOfferSlots(four.slice(0, 3), [1], 4)).toBeNull();
    expect(partialOfferSlots(four.slice(0, 2), [3], 4)).toBeNull();
  });

  it("counts a read name in the fourth slot, and not in a fifth", () => {
    const read = [{ text: "最終型態", region_index: 3 }, { text: "最終型態", region_index: 4 }];
    expect(unmatchedRegions(read, [], 4)).toEqual([3]);
    expect(unmatchedRegions(read, [])).toEqual([]);
  });

  it("is tracked and kept up by three of its four cards, like three cards by two", () => {
    let tracker = trackOffer(EMPTY_TRACKER, four, [], 4);
    expect(tracker.key).toBe("a|b|c|d");
    expect(offerConfirmed(tracker)).toBe(true);
    tracker = trackOffer(tracker, four.slice(0, 3), [], 4);
    expect(tracker.key).toBe("a|b|c|d");
    expect(tracker.misses).toBe(0);
    // Two of four is not enough to keep it.
    tracker = trackOffer(tracker, four.slice(0, 2), [], 4);
    expect(tracker.misses).toBe(1);
  });

  it("is the other screen only when every one of the four names is unmatched", () => {
    expect(trackOtherScreen(0, true, 0, 3, 4)).toBe(0);
    expect(trackOtherScreen(0, true, 0, 4, 4)).toBe(1);
    expect(trackOtherScreen(0, true, 0, 3)).toBe(1);
  });
});
