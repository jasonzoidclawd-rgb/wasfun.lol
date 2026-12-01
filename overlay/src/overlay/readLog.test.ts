import { describe, expect, it } from "vitest";
import { nextReadToLog, offerReadEntry } from "./readLog";

const read = (text: string, region_index: number) => ({ text, region_index });
const card = (slug: string, regionIndex: number) => ({ augment: { slug }, regionIndex });

describe("offerReadEntry", () => {
  it("keeps every name as read, the matches and the offer on screen, by card slot", () => {
    // A reroll put an unmatched card in slot 0 while the old offer stays shown.
    const entry = offerReadEntry(
      [read("最終型態", 1), read("三連身", 0), read("基本功夫", 2)],
      [card("back-to-basics", 2), card("final-form", 1)],
      3,
      "triggered-inferno|final-form|back-to-basics",
      ["triggered-inferno", "final-form", "back-to-basics"],
    );
    expect(entry).toEqual({
      cards: 3,
      read: [[0, "三連身"], [1, "最終型態"], [2, "基本功夫"]],
      matched: [[1, "final-form"], [2, "back-to-basics"]],
      tracked: "triggered-inferno|final-form|back-to-basics",
      shown: ["triggered-inferno", "final-form", "back-to-basics"],
    });
  });
});

describe("nextReadToLog", () => {
  it("writes a look only when it differs from the last one written", () => {
    const first = offerReadEntry([read("三連射", 0)], [], 3, null, null);
    const logged = nextReadToLog(first, null);
    expect(logged).not.toBeNull();
    expect(nextReadToLog(offerReadEntry([read("三連射", 0)], [], 3, null, null), logged!.key)).toBeNull();
    expect(nextReadToLog(offerReadEntry([read("三連身", 0)], [], 3, null, null), logged!.key)).not.toBeNull();
  });
});
