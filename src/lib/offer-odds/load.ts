import { readFileSync } from "node:fs";
import path from "node:path";
import { localizedName } from "@/lib/i18n/localized-name";
import { RARITY_JOINT_V16_23, parseRarityJoint, type DeckCard, type OfferModelInputs, type Rarity, type RarityJointTable } from "./model";

export const MIN_INITIAL_OFFER_JOINT_GAMES = 500;

/** data/internal/augment-offer-model.json, written by scripts/augment_offer_model.py. */
export interface OfferModelFile extends OfferModelInputs {
  schemaVersion: 1;
  sample: {
    games: number;
    cleanGames: number;
    cleanRounds: number;
    fittedScreens: number;
    /** Patches the screens come from when earlier patches were pooled in (--rounds-patches). */
    patches?: string[];
    picks?: { source: string; players: number };
  };
  /** Where the champion decks come from; ARAMKit can still be on the previous patch. */
  poolSource?: { provider: string; file: string; patch: string | null };
  tau: number;
  checks: {
    singleRarityScreens: Record<string, number>;
    deadCards: { reappeared: number; expectedIfNotRemoved: number };
    firstScreenCards: { total: number; inChampionList: number; outsideAvailableStages: number };
    /** Rounds counted for rerollRarity, and those where one slot changed twice (a split or merged row). */
    rerolls?: { rounds: number; slotChangedTwice: number };
  };
  /** Initial-offer-only 81-state 4-stage joint counts from overlay OCR screens (never from post-game picked tiers). */
  rarityJointScreens?: { games: number; table: RarityJointTable };
  /** Set on load: whose rarity table the odds use (ours, or ARAMKit's public 16.23 release when ours is missing). */
  rarityJointSource: "overlay-screens" | "aramkit-16.23";
  slugs: string[];
  rarity: Record<string, Rarity>;
  pools: Record<string, number[]>;
  stageLimits: Record<string, Record<string, number[]>>;
}

interface NamedRecord {
  slug: string;
  name: string;
  name_zh_TW?: string;
}

let cached: OfferModelFile | null = null;

export function loadOfferModel(root = process.cwd()): OfferModelFile {
  if (!cached) {
    const raw = JSON.parse(readFileSync(path.join(root, "data", "internal", "augment-offer-model.json"), "utf-8")) as OfferModelFile;
    const ownJoint =
      parseRarityJoint(raw.rarityJoint) ??
      (raw.rarityJointScreens && raw.rarityJointScreens.games >= MIN_INITIAL_OFFER_JOINT_GAMES
        ? parseRarityJoint(raw.rarityJointScreens.table)
        : null);
    cached = {
      ...raw,
      rarityJoint: ownJoint ?? RARITY_JOINT_V16_23.table,
      rarityJointSource: ownJoint ? "overlay-screens" : "aramkit-16.23",
    };
  }
  return cached;
}

export function championDeck(model: OfferModelFile, champion: string): DeckCard[] {
  const limits = model.stageLimits[champion] ?? {};
  return (model.pools[champion] ?? []).map((i) => {
    const slug = model.slugs[i];
    return { slug, rarity: model.rarity[slug], rounds: limits[slug] ?? [1, 2, 3, 4] };
  });
}

function readNames(file: string, key: "augments" | "champions", root: string): Map<string, string> {
  const doc = JSON.parse(readFileSync(path.join(root, "public", "data", file), "utf-8")) as Record<string, NamedRecord[]>;
  return new Map((doc[key] ?? []).map((r) => [r.slug, localizedName(r, "zh-TW")]));
}

/** zh-TW display names for augments and champions (the page is the owner's, in zh-TW). */
export function displayNames(root = process.cwd()): { augments: Map<string, string>; champions: Map<string, string> } {
  return { augments: readNames("augments.json", "augments", root), champions: readNames("champions.json", "champions", root) };
}
