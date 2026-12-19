import { evaluateTree, slotValue, type TooltipFileLike } from "./evaluate";

/**
 * The crit family of the stacking engine: builds a crit stat sheet from Riot's own item and augment
 * values and explains, step by step, how they combine. Every step carries one of the project's
 * claim labels (CLAUDE.md "Claims about correctness"); a rule the game files do not state is
 * "unverified" (a source such as the wiki says it) or a "gap" (no number is given).
 */
export type ClaimLabel = "measured" | "independent" | "official" | "unverified" | "gap";

export type CritBuild = {
  items: string[];
  augments: string[];
  ap: number;
  /**
   * The champion record's own `critDamageMultiplier` (champion-spell-numbers.json `record`),
   * 2.0 = 200%. Leave it out when the record was not read: the sheet then reports the gap.
   */
  baseCritDamage?: number;
};

/** Raw DataValues by augment id, as augment-spell-calculations.json keeps them. */
export type RawAugmentValues = Record<string, { values?: Record<string, number | number[]> } | undefined>;

/** Augments that grant crit chance: their id in the game files and the slot holding the amount. */
const CRIT_CHANCE_AUGMENTS: Record<string, { id: string; slot: string }> = {
  "its-critical": { id: "ARAM_ItsCritical", slot: "CritChance" },
  "jeweled-gauntlet": { id: "ARAM_JeweledGauntlet", slot: "CritGranted" },
  "jeweled-bracelet": { id: "JeweledBracelet", slot: "CritChance" },
  "critical-healing": { id: "ARAM_CriticalHealing", slot: "CritChance" },
  "critical-rhythm": { id: "CriticalRhythm", slot: "CritChance" },
  "double-tap": { id: "ARAM_DoubleTap", slot: "Calc_Crit_Chance" },
  "soul-siphon": { id: "ARAM_SoulSiphon", slot: "CritChance" },
  "tank-it-or-leave-it": { id: "ARAM_TankItOrLeaveIt", slot: "CritChance" },
  vulnerability: { id: "ARAM_Vulnerability", slot: "CritChance" },
  zealot: { id: "ARAM_Zealot", slot: "Calc_Crit_Chance" },
  "twin-fire": { id: "Twinfire", slot: "CrtiChance" },
};

const INFINITY_EDGE = "3031";

export type CritSource = { from: string; critChance: number };

export type CritSheet = {
  /** Every source added up, 1.0 = 100%. */
  rawCritChance: number;
  /** min(raw, 100%): the cap is a rule the game files do not state. */
  critChance: number;
  /** Crit damage the items add on top of the base multiplier, 1.0 = 100%. */
  bonusCritDamage: number;
  /** The champion record's base multiplier; null when it was not supplied. */
  baseCritDamage: number | null;
  /** Base plus item bonus (adding them is our reading); null while the base is a gap. */
  critDamage: number | null;
  sources: CritSource[];
  gaps: string[];
};

export function critSheet(file: TooltipFileLike, build: CritBuild): CritSheet {
  const sources: CritSource[] = [];
  const gaps: string[] = [];
  let bonusCritDamage = 0;
  for (const id of build.items) {
    const stats = file.items?.[id]?.stats;
    if (!stats) {
      gaps.push(`item ${id} is not in the game files`);
      continue;
    }
    const chance = slotValue(stats, "FlatCritChanceMod")?.b?.[0];
    if (chance) sources.push({ from: `item ${id}`, critChance: chance / 100 });
    bonusCritDamage += (slotValue(stats, "FlatCritDamageMod")?.b?.[0] ?? 0) / 100;
  }
  for (const slug of build.augments) {
    const known = CRIT_CHANCE_AUGMENTS[slug];
    if (!known) continue;
    const value = slotValue(file.augments?.[known.id]?.text, known.slot);
    if (!value) {
      gaps.push(`augment ${slug}: slot ${known.slot} is not in the game files`);
      continue;
    }
    // Points (25 = 25%); Jeweled Gauntlet adds 0.045 points per AP.
    const out = evaluateTree(value, { stats: { ap: build.ap }, rank: 1, level: 18 });
    if (!out.ok) {
      gaps.push(`augment ${slug}: ${out.gap}`);
      continue;
    }
    sources.push({ from: `augment ${slug}`, critChance: out.value / 100 });
  }
  const rawCritChance = sources.reduce((sum, s) => sum + s.critChance, 0);
  const baseCritDamage = build.baseCritDamage ?? null;
  if (baseCritDamage === null) {
    gaps.push("base crit multiplier: the champion record's critDamageMultiplier was not supplied");
  }
  return {
    rawCritChance,
    critChance: Math.min(1, rawCritChance),
    bonusCritDamage,
    baseCritDamage,
    critDamage: baseCritDamage === null ? null : round(baseCritDamage + bonusCritDamage),
    sources,
    gaps,
  };
}

export type CritStep = {
  id: "raw-crit" | "capped-crit" | "crit-damage" | "excoriate" | "upgrade-ie-untold" | "jeweled-gauntlet";
  /** The step's number, 1.0 = 100%; null when a rule it needs is a gap. */
  value: number | null;
  label: ClaimLabel;
  /** Where the numbers and the rule come from. */
  source: string;
  reason?: string;
  /** What the value would be under each reading of an open rule. */
  range?: Record<string, number>;
};

export function explainCrit(file: TooltipFileLike, build: CritBuild, raw: RawAugmentValues = {}): CritStep[] {
  const sheet = critSheet(file, build);
  const steps: CritStep[] = [
    {
      id: "raw-crit",
      value: sheet.rawCritChance,
      label: "unverified",
      source: `${sheet.sources.map((s) => s.from).join(" + ")}: each value from the game files; adding them is not stated there`,
    },
    {
      id: "capped-crit",
      value: sheet.critChance,
      label: "unverified",
      source: "the 100% cap is not stated in the game files",
    },
    sheet.critDamage === null
      ? {
          id: "crit-damage",
          value: null,
          label: "gap",
          source: `items add ${sheet.bonusCritDamage} (game files)`,
          reason: "the champion record's critDamageMultiplier was not supplied",
        }
      : {
          id: "crit-damage",
          value: sheet.critDamage,
          label: "unverified",
          source: `champion record ${sheet.baseCritDamage} + items ${sheet.bonusCritDamage}: each value from the game files; adding them is not stated there`,
        },
  ];

  if (build.augments.includes("upgrade-infinity-edge") && build.items.includes(INFINITY_EDGE)) {
    const share = slotValue(file.augments?.ARAM_Upgrade_IE?.text, "CritChanceToDamage")?.b?.[0];
    steps.push(
      share === undefined
        ? { id: "excoriate", value: null, label: "gap", source: "game files", reason: "CritChanceToDamage missing" }
        : {
            id: "excoriate",
            value: null,
            label: "gap",
            source: `up to ${share}% of crit chance as random bonus crit damage (game files)`,
            reason: "the game files do not say whether it reads raw or capped crit chance (the wiki says raw), nor how the roll is spread",
            range: {
              ifRaw: round((share / 100) * sheet.rawCritChance),
              ifCapped: round((share / 100) * sheet.critChance),
            },
          },
    );
  }

  const untold = raw.ARAM_Upgrade_IE?.values?.BonusCritDMG;
  if (build.augments.includes("upgrade-infinity-edge") && typeof untold === "number") {
    steps.push({
      id: "upgrade-ie-untold",
      value: untold,
      label: "unverified",
      source: `the augment's record states BonusCritDMG ${untold} (game files)`,
      reason: "the tooltip never mentions it and the files do not say whether or how the game applies it, so it is not added to crit damage",
    });
  }

  if (build.augments.includes("jeweled-gauntlet")) {
    const extra = slotValue(file.augments?.ARAM_JeweledGauntlet?.text, "CritDamageTooltip")?.b?.[0];
    steps.push(
      extra === undefined
        ? { id: "jeweled-gauntlet", value: null, label: "gap", source: "game files", reason: "CritDamageTooltip missing" }
        : {
            id: "jeweled-gauntlet",
            value: extra / 100,
            label: "official",
            source: `abilities crit for ${extra}% more damage (game files)`,
            reason:
              "whether bonus crit damage (Infinity Edge, Excoriate) is added on top, and that it skips abilities that can already crit, is only the wiki's word",
          },
    );
  }
  return steps;
}

const round = (value: number) => Math.round(value * 1e6) / 1e6;
