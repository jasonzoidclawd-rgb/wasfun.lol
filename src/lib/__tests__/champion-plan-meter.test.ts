import { describe, expect, it } from "vitest";
import { FREE_PLANS_ANON, SIGN_IN_BONUS, limitFor, openPlan, parseState, today } from "@/lib/champion-plans/meter";

const now = new Date(2026, 8, 27, 15);

describe("champion plan meter", () => {
  it("gives anonymous visitors the base allowance and signed-in visitors the bonus", () => {
    expect(limitFor("anon")).toBe(FREE_PLANS_ANON);
    expect(limitFor("free")).toBe(FREE_PLANS_ANON + SIGN_IN_BONUS);
  });

  it("spends one plan per new champion, reopens for free, then locks", () => {
    let s = today(null, now);
    for (const slug of ["a", "b", "c"]) {
      const r = openPlan(s, slug, "anon");
      expect(r.access && r.spent).toBe(true);
      s = r.state;
    }
    expect(openPlan(s, "a", "anon")).toMatchObject({ access: true, spent: false, left: 0 });
    expect(openPlan(s, "d", "anon")).toMatchObject({ access: false, spent: false });
    // signing in lifts the cap by the bonus
    expect(openPlan(s, "d", "free")).toMatchObject({ access: true, spent: true, left: SIGN_IN_BONUS - 1 });
  });

  it("never meters members", () => {
    const s = { day: "2026-09-27", opened: ["a", "b", "c", "d", "e"] };
    expect(openPlan(s, "z", "member")).toMatchObject({ access: true, spent: false });
  });

  it("survives corrupt storage and drops junk entries", () => {
    expect(parseState("not json")).toBeNull();
    expect(today(parseState("not json"), now)).toEqual({ day: "2026-09-27", opened: [] });
    const junk = { day: "2026-09-27", opened: ["ahri", 5, "", "<script>", "ahri", "lux"] };
    expect(today(junk, now).opened).toEqual(["ahri", "lux"]);
  });

  it("resets at midnight", () => {
    const s = { day: "2026-09-26", opened: ["a", "b", "c"] };
    expect(today(s, now).opened).toEqual([]);
  });
});
