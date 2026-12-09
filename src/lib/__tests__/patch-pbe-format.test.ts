import { describe, expect, test } from "vitest";
import { formatPbeValue } from "@/lib/patch-notes/pbe";

describe("PBE change presentation", () => {
  test("strips CDragon markup and template placeholders from text values", () => {
    expect(
      formatPbeValue("<mainText><stats> 25</stats><br><br>@TooltipValue@ %i:cooldown%</mainText>"),
    ).toBe("25 #");
  });

  test("marks a number slot with # and keeps punctuation on its word (26.24 PBE Big Shot)", () => {
    // Was "Damage . ( Attack Speed to Critical Strike Damage )" with the slots dropped.
    expect(
      formatPbeValue(
        "<crit>Critical Strike Damage</crit>.<br>(<attackSpeed>@Calc_AS_To_Crit_Damage@ Attack Speed</attackSpeed> to <crit>@Calc_Crit_Damage_Per_AS@ Critical Strike Damage</crit>)<br><br><rules>Current bonus: @f1.1@%</rules>",
      ),
    ).toBe("Critical Strike Damage. (# Attack Speed to # Critical Strike Damage) Current bonus: #%");
  });

  test("never prints the per-champion {{SpellName}} slot raw (26.24: Echo Cast, Stay Resolute)", () => {
    // In game the client fills {{SpellName}} with the chosen ability's name;
    // the public change text has no champion, so it names the slot instead.
    expect(formatPbeValue("Casting your {{SpellName}} sends a clone of the ability.")).toBe(
      "Casting your [ability] sends a clone of the ability.",
    );
    expect(formatPbeValue("Damaging enemy champions with {{ SpellName }} grants you @ARMR_Inc@ Armor")).toBe(
      "Damaging enemy champions with [ability] grants you # Armor",
    );
    // Any other {{Token}} slot is dropped.
    expect(formatPbeValue("Gain {{ Item_Keyword_X }} power")).toBe("Gain power");
  });

  test("keeps numeric arrays deterministic", () => {
    expect(formatPbeValue([8, 7, 6])).toBe("[8,7,6]");
  });
});
