import type {
  ChampionBaseStats,
  ChampionTag,
  PoolRules,
} from "../scoring";
import type { LocalizedNames } from "../model/names";
import type { ChampionTiers } from "../model/presentation";

// The data the installer ships (`overlay/public/data`, copied from the site's
// generated `public/data` by scripts/sync-data.mjs).

export interface OverlayAugment extends LocalizedNames {
  slug: string;
  /** CDragon's roster id, the client's number for the augment in match history. */
  rosterId?: number;
  name: string;
  rarity: "silver" | "gold" | "prismatic";
  win_rate: number | null;
  icon: string;
  description?: string;
  wikiDescription?: string;
  notes?: string[];
  set?: string;
  wikiSet?: string;
  kit_tags?: ChampionTag[];
  flags?: {
    system_breaker?: boolean;
    lifecycle?: string;
  };
}

export interface OverlayChampion extends LocalizedNames {
  slug: string;
  /** Riot's champion key, the number the League client uses, as text. */
  id?: string;
  name: string;
  win_rate: number | null;
  tags: string[];
  kit_tags?: ChampionTag[];
  baseStats?: ChampionBaseStats;
}

export interface OverlayCombo {
  champion: string;
  augment: string;
  augmentSlug?: string;
  tier: string;
}

export interface OverlayData {
  augments: OverlayAugment[];
  champions: OverlayChampion[];
  combos: OverlayCombo[];
  poolRules: PoolRules;
  /** ARAMKit's tier per champion and augment, the grade each card shows. */
  tiers: ChampionTiers;
}

export async function loadJson<T>(path: string): Promise<T> {
  const response = await fetch(new URL(path, window.location.origin));
  if (!response.ok) {
    throw new Error(`Failed to load ${path}: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function loadOverlayData(): Promise<OverlayData> {
  const [augments, champions, combos, poolRules, tiers] = await Promise.all([
    loadJson<{ augments: OverlayAugment[] }>("/data/augments.json"),
    loadJson<{ champions: OverlayChampion[] }>("/data/champions.json"),
    loadJson<{ combos: OverlayCombo[] }>("/data/combos.json"),
    loadJson<PoolRules>("/data/pool-rules.json"),
    loadJson<ChampionTiers>("/data/champion-tiers.json"),
  ]);
  return {
    augments: augments.augments,
    champions: champions.champions,
    combos: combos.combos,
    poolRules,
    tiers,
  };
}
