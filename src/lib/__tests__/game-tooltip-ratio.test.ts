import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import locales from "@/i18n/locales.json";
import { annotatePercentSigns, type TooltipEntry, type TooltipPart, type TooltipValue } from "@/lib/game-tooltips/data";
import { percentSignBeside } from "@/lib/game-tooltips/markup";
import { tooltipNumber } from "@/lib/game-tooltips/number";
import { isFractionStat, ratioText, scaleKnown, type RatioFormat } from "@/lib/game-tooltips/ratio";

type TooltipFile = Parameters<typeof annotatePercentSigns>[0];
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf-8");
const tooltips = (code: string) => JSON.parse(read(`public/data/game-tooltips/${code}.json`)) as TooltipFile;
const english = annotatePercentSigns(tooltips("en"), tooltips("en"));

const format = (code: string): RatioFormat => {
  const t = JSON.parse(read(`messages/${code}.json`)).gameTooltip as Record<string, string> & { stat: Record<string, string> };
  return {
    num: (value, max) => tooltipNumber(value, code, max),
    statLabel: (stat) => (stat.startsWith("stacks") ? t.perStack : (t.stat[stat.replace(/^target_/, "")] ?? stat)),
    perHundred: (amount, stat) => t.perHundred.replace("{amount}", amount).replace("{stat}", stat),
    perHundredPoints: (amount, stat) => t.perHundredPoints.replace("{amount}", amount).replace("{stat}", stat),
  };
};
const en = format("en");

/**
 * The checkers' stat table in scripts/tooltip_crosscheck.py (POINTS, level 1): what a stat is
 * inside Riot's formulas. It was written for the blind recomputation, apart from the page, and
 * already held heal and shield power as 0.15 while the page printed it in points (26.23).
 */
const POINTS: Record<string, number> = Object.fromEntries(
  [...(/POINTS = \[\s*\{([^}]*)\}/.exec(read("scripts/tooltip_crosscheck.py"))?.[1] ?? "").matchAll(/"([a-z_]+)": ([0-9.]+)/g)].map(
    ([, key, value]) => [key, Number(value)],
  ),
);
// A stat Riot keeps as a 0-1 (or 1.75 crit damage) fraction sits below 3 in that table; every
// point stat (AP, health, lethality, Fury) sits far above.
const fractionInTable = (stat: string) => POINTS[stat] < 3;

/** Every value of a file with whether it is printed as a percent, skipping formula trees (tree tests). */
function values(file: TooltipFile): { where: string; value: TooltipValue; percent: boolean }[] {
  const out: { where: string; value: TooltipValue; percent: boolean }[] = [];
  const take = (where: string, value: TooltipValue, sign: boolean) => {
    if (value.split) return value.split.forEach((part, i) => take(`${where} split ${i}`, part, sign));
    if (value.r && !value.x) out.push({ where, value, percent: Boolean(value.pct) || sign });
  };
  const parts = (where: string, list: TooltipPart[] | undefined) =>
    (list ?? []).forEach((part, i) => typeof part !== "string" && take(`${where} ${part.n ?? i}`, part, Boolean(part.ps)));
  const entry = (where: string, e: TooltipEntry | { text?: TooltipPart[]; stats?: TooltipPart[] }) => {
    parts(`${where} text`, e.text);
    if ("below" in e) parts(`${where} below`, e.below);
    if ("stats" in e) parts(`${where} stats`, e.stats);
    if ("levelUp" in e) (e.levelUp ?? []).forEach((row) => take(`${where} levelUp ${row.label}`, row.value, false));
  };
  for (const [id, e] of Object.entries(file.augments ?? {})) entry(`augment ${id}`, e);
  for (const [champion, slots] of Object.entries(file.spells ?? {}))
    for (const [slot, e] of Object.entries(slots)) entry(`spell ${champion} ${slot}`, e);
  for (const [id, e] of Object.entries(file.items ?? {})) entry(`item ${id}`, e);
  return out;
}

/**
 * How a reader turns the English ratio text back into a number, written from the wording alone:
 * "+60% AP" is 0.6 x AP; "+0.5 per 100 AP" is 0.5 per 100 AP; inside a percent value the "%" of
 * a "per 100" form is the value's own percent point ("+4% per 100 AP" of max health), elsewhere
 * it is x 0.01. The stat is read as the game's stat panel shows it (15 for 15% heal and shield
 * power). The result is in the value's own units, rounded the way the text is.
 */
function readBack(text: string, percent: boolean, shown: number): { amount: number; digits: number; contribution: number } {
  const m = /^\+(-?[0-9.]+)(?:\s?\/\s?-?[0-9.]+)*(?:–-?[0-9.]+)?(%?) ?(per 100(%?) )?/.exec(text);
  if (!m) throw new Error(`unreadable ratio text: ${text}`);
  const [, number, sign, per] = m;
  const amount = Number(number);
  const digits = number.split(".")[1]?.length ?? 0;
  const unit = sign && (!per || !percent) ? amount / 100 : amount;
  return { amount, digits, contribution: per ? (unit * shown) / 100 : unit * shown };
}

describe("tooltip ratio scale", () => {
  it("classifies every stat the same way the generator, the formula evaluator and the checkers' table do", () => {
    const python = /FRACTION_INPUTS = \{([^}]*)\}/.exec(read("scripts/game_tooltips.py"))?.[1] ?? "";
    const generator = [...python.matchAll(/"([a-z_]+)"/g)].map(([, key]) => key);
    expect(generator).toContain("heal_shield_power");
    for (const key of generator) expect(isFractionStat(key), key).toBe(true);
    // every stat code scripts/spell_formula.py names is one the page knows the scale of
    const named = /STAT_NAMES = \{([\s\S]*?)\n\}/.exec(read("scripts/spell_formula.py"))?.[1] ?? "";
    const stats = [...named.matchAll(/^\s+\d+: "([a-z_]+)"/gm)].map(([, key]) => key);
    expect(stats.length).toBeGreaterThan(15);
    for (const key of stats) expect(scaleKnown(key), key).toBe(true);
    for (const [key] of Object.entries(POINTS).filter(([key]) => !["level", "stacks"].includes(key)))
      expect(isFractionStat(key), `${key} in tooltip_crosscheck POINTS`).toBe(fractionInTable(key));
  });

  it("prints heal and shield power per 100%, not 100 times too high (26.23 Enchanting Butterflies, Empowered by the Faithful)", () => {
    const hsp = (c: number) => ({ s: "heal_shield_power", c: [c], u: "pct" as const });
    expect(ratioText(hsp(300), false, en)).toBe("+300 per 100% Heal and Shield Power"); // was "+30000%"
    expect(ratioText(hsp(750), false, en)).toBe("+750 per 100% Heal and Shield Power"); // was "+75000%"
    expect(ratioText(hsp(20), true, en)).toBe("+20% per 100% Heal and Shield Power"); // Mercy's Strike 2.5% + ...
  });

  it("reads a value Riot's template follows with its own % as a percent (Amumu W was +50% per 100 AP)", () => {
    const amumu = english.spells?.amumu?.W.text.find((p): p is TooltipValue => typeof p !== "string" && p.n === "TotalHealthDamage");
    expect(amumu?.ps).toBe(true);
    expect(ratioText(amumu!.r![0], true, en)).toBe("+0.5% per 100 AP");
    // German "50&nbsp;%" and Turkish "%50" are the same sign; a closing icon "%i:cooldown%" is none
    expect(percentSignBeside([{ b: [1] }, "&nbsp;% Schaden"], 0)).toBe(true);
    expect(percentSignBeside(["hasarı %", { b: [1] }], 1)).toBe(true);
    expect(percentSignBeside(["%i:cooldown%", { b: [1] }], 1)).toBe(false);
    // Russian Biscuit carries a stray "%" after a heal of 20 (+1.5% max Health); English decides
    const ru = annotatePercentSigns(tooltips("ru"), tooltips("en"));
    const biscuit = ru.items?.["2010"]?.text?.find((p): p is TooltipValue => typeof p !== "string" && p.n === "TotalHealCalcTOOLTIP");
    expect(biscuit?.ps).toBe(false);
  });

  it("prints every ratio on every page so that reading it back gives the data's number (26.23, all entries)", () => {
    const rows = values(english);
    let checked = 0;
    const wrong: string[] = [];
    for (const { where, value, percent } of rows) {
      for (const r of value.r ?? []) {
        if (r.u === "per") continue;
        const stat = r.s.replace(/^target_/, "");
        if (!(stat in POINTS)) {
          wrong.push(`${where}: ${r.s} has no entry in the checkers' table`);
          continue;
        }
        const inside = POINTS[stat];
        const shown = fractionInTable(stat) ? inside * 100 : inside;
        const coefficient = (r.lv ?? r.c ?? [])[0];
        const text = ratioText(r, percent, en);
        const back = readBack(text, percent, shown);
        // what the printed amount should be for the reading to give coefficient x stat exactly
        const exact = (back.amount * (coefficient * inside)) / back.contribution;
        checked += 1;
        if (Math.abs(back.amount - exact) > 0.5 * 10 ** -back.digits + 1e-9)
          wrong.push(`${where}: "${text}" reads ${back.contribution} at ${shown}, the data gives ${coefficient * inside}`);
      }
    }
    expect(checked).toBeGreaterThan(1500);
    expect(wrong).toEqual([]);
  });

  it("prints the same amounts in every language", () => {
    for (const { code } of locales.locales) {
      const file = annotatePercentSigns(tooltips(code), tooltips("en"));
      const butterflies = file.augments?.EnchantingButterflies?.text.find(
        (p): p is TooltipValue => typeof p !== "string" && p.n === "SingleFireDamage",
      );
      const hsp = butterflies?.r?.find((r) => r.s === "heal_shield_power");
      const text = ratioText(hsp!, false, format(code));
      expect(text, code).toContain("+300");
      expect(text, code).not.toContain("30000");
    }
  });
});
