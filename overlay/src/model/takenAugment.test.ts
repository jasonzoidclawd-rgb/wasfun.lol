import { describe, expect, it } from "vitest";
import { cardUnderPointer, takenFrom } from "./takenAugment";

const window = { x: 100, y: 50, width: 1600, height: 900 };
const at = (across: number, down: number, w = window) => ({
  pointer: { x: w.x + across * w.width, y: w.y + down * w.height },
  window: w,
});

describe("cardUnderPointer", () => {
  it("names the card the pointer is on, left to right", () => {
    expect(cardUnderPointer(at(0.3, 0.4))).toBe(0);
    expect(cardUnderPointer(at(0.5, 0.3))).toBe(1);
    expect(cardUnderPointer(at(0.7, 0.6))).toBe(2);
  });

  it("names none between two cards, above or below them, or off the window", () => {
    expect(cardUnderPointer(at(0.4, 0.4))).toBeNull();
    expect(cardUnderPointer(at(0.5, 0.1))).toBeNull();
    // The reroll buttons and the button that hides the cards.
    expect(cardUnderPointer(at(0.5, 0.78))).toBeNull();
    expect(cardUnderPointer(at(1.2, 0.4))).toBeNull();
    expect(cardUnderPointer({ pointer: { x: 0, y: 0 }, window: { x: 0, y: 0, width: 0, height: 0 } })).toBeNull();
  });

  it("finds the cards in the centred 16:9 box of an ultrawide window", () => {
    const wide = { x: 0, y: 0, width: 3440, height: 1440 };
    // The box is 2560 wide, from x 440; its middle card is the window's middle.
    expect(cardUnderPointer(at(0.5, 0.4, wide))).toBe(1);
    // 0.3 of the box is x 1208: the left card, which in window shares is 0.351.
    expect(cardUnderPointer({ pointer: { x: 440 + 0.3 * 2560, y: 600 }, window: wide })).toBe(0);
    // 0.25 of the window (x 860) is only 0.164 of the box: left of every card.
    expect(cardUnderPointer(at(0.25, 0.4, wide))).toBeNull();
  });
});

describe("takenFrom", () => {
  const offer = [
    { slot: 0, slug: "bees" },
    { slot: 2, slug: "tank-engine" },
  ];

  it("is the augment in the slot the pointer was on", () => {
    expect(takenFrom(offer, 0)).toBe("bees");
    expect(takenFrom(offer, 2)).toBe("tank-engine");
  });

  it("is none for no slot, or a slot whose card was not read", () => {
    expect(takenFrom(offer, null)).toBeNull();
    expect(takenFrom(offer, 1)).toBeNull();
    expect(takenFrom([], 0)).toBeNull();
  });
});

describe("cardUnderPointer in a four-card offer", () => {
  const over = (across: number, down: number) => ({
    pointer: { x: across * 1920, y: down * 1080 },
    window: { x: 0, y: 0, width: 1920, height: 1080 },
  });

  it("finds each of the four cards by its frames, and none in a gap", () => {
    expect(cardUnderPointer(over(0.21, 0.4), 4)).toBe(0);
    expect(cardUnderPointer(over(0.404, 0.4), 4)).toBe(1);
    expect(cardUnderPointer(over(0.596, 0.4), 4)).toBe(2);
    expect(cardUnderPointer(over(0.79, 0.4), 4)).toBe(3);
    // Between cards 1 and 2 (x 568-616 of 1920) and on the reroll buttons.
    expect(cardUnderPointer(over(0.308, 0.4), 4)).toBeNull();
    expect(cardUnderPointer(over(0.404, 0.7), 4)).toBeNull();
  });

  it("keeps reading three columns without a count", () => {
    expect(cardUnderPointer(over(0.5, 0.4))).toBe(1);
    expect(cardUnderPointer(over(0.79, 0.4))).toBeNull();
  });
});
