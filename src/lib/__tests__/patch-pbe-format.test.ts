import { describe, expect, test } from "vitest";
import { formatPbeValue } from "@/lib/patch-notes/pbe";

describe("PBE change presentation", () => {
  test("strips CDragon markup and template placeholders from text values", () => {
    expect(
      formatPbeValue("<mainText><stats> 25</stats><br><br>@TooltipValue@ %i:cooldown%</mainText>"),
    ).toBe("25");
  });

  test("never prints the per-champion {{SpellName}} slot raw (26.24: Echo Cast, Stay Resolute)", () => {
    // In game the client fills {{SpellName}} with the chosen ability's name;
    // the public change text has no champion, so it names the slot instead.
    expect(formatPbeValue("Casting your {{SpellName}} sends a clone of the ability.")).toBe(
      "Casting your [ability] sends a clone of the ability.",
    );
    expect(formatPbeValue("Damaging enemy champions with {{ SpellName }} grants you @ARMR_Inc@ Armor")).toBe(
      "Damaging enemy champions with [ability] grants you Armor",
    );
    // Any other {{Token}} slot is dropped like an @Value@ placeholder.
    expect(formatPbeValue("Gain {{ Item_Keyword_X }} power")).toBe("Gain power");
  });

  test("keeps numeric arrays deterministic", () => {
    expect(formatPbeValue([8, 7, 6])).toBe("[8,7,6]");
  });
});
